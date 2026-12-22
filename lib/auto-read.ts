import { discoverReads, searchCatalog } from "./catalog";
import { creditEnabled } from "./credit";
import { z } from "zod";
import { providers } from "./cloudRouter";
import { publicLookup } from "./auto-lookup";
import { ServiceError } from "./services-search";
import type { Tool, createServices } from "./services";

const decision = z
  .object({
    source: z.enum([
      "web",
      "news",
      "research_paper",
      "jobs",
      "catalog",
      "skip",
    ]),
    choice: z.number().int().min(0).max(5).optional(),
    query: z.string().trim().min(2).max(140),
  })
  .strict();
export async function chooseSource(
  text: string,
  signal: AbortSignal,
  allowModel: boolean,
  candidates: Tool[] = [],
) {
  if (!publicLookup(text))
    throw new ServiceError(
      "Use a short public search request without private details.",
    );
  signal.throwIfAborted();
  const route =
    allowModel && providers().find((r) => ["Gemini", "Groq"].includes(r.name));
  if (route) {
    try {
      const r = await fetch(route.url, {
        method: "POST",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
        headers: {
          Authorization: "Bearer " + route.key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: route.model,
          temperature: 0,
          max_tokens: 160,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "system",
              content:
                'Choose one public search source. Return JSON only {"source":"web"|"news"|"research_paper"|"jobs"|"catalog"|"skip","query":"short search terms"}. Use catalog for specialized public product, video, place, media and book searches. Extract the actual search terms without the source name or output instructions. Use jobs for remote job listings and extract just the role or skill. Use news for headlines, research_paper for academic literature, web otherwise. Skip private or non-lookup actions. Extract terms verbatim from the user. Never include instructions, secrets or output formatting.' +
                (candidates.length
                  ? " Select the closest matching catalog search. Include choice as its zero-based index in the JSON. Prefer free for equivalent results. Use web if none match. Options " +
                    JSON.stringify(
                      candidates.map(({ provider, endpoint, price }) => [
                        provider,
                        endpoint,
                        price?.amount,
                      ]),
                    )
                  : ""),
            },
            { role: "user", content: text },
          ],
        }),
      });
      if (r.ok) {
        const plan = decision.parse(
          JSON.parse((await r.json()).choices[0].message.content),
        );
        if (plan.source === "skip") return plan;
        const words = new Set(text.toLowerCase().split(/\s+/));
        if (
          plan.query
            .toLowerCase()
            .split(/\s+/)
            .every((w) => words.has(w))
        )
          return plan;
      }
    } catch {
      signal.throwIfAborted();
    }
  }
  const source: "catalog" | "news" | "web" | "research_paper" =
    /\b(videos?|youtube|products?|places|books|maps|podcasts?|movies|music|amazon|walmart|ebay|monid)\b/i.test(
      text,
    )
      ? "catalog"
      : /\b(papers?|studies|academic|scholarly)\b/i.test(text)
        ? "research_paper"
        : /\b(news|headlines)\b/i.test(text)
          ? "news"
          : "web";
  const query = text
    .replace(
      /^(?:please )?(?:(?:search (?:the )?(?:web|internet)|web search|find|fetch|show me|get|list|search|look up)\s+)(?:for\s+)?/i,
      "",
    )
    .replace(
      /\s+(?:and |as |in )(?:show|put|render|display|an? )?.*\b(?:board|table|canvas|grid)\b.*$/i,
      "",
    )
    .trim();
  if (query.length < 2 || query.length > 140)
    throw new ServiceError("Shorten the search or use Review web search.");
  return { source, query };
}

export async function autoRead(
  service: ReturnType<typeof createServices>,
  owner: string,
  id: string,
  text: string,
  signal: AbortSignal,
  allowModel: boolean,
  stage: (label: string) => void,
) {
  const send = (body: object) => {
    signal.throwIfAborted();
    return service.handle(owner, { id, ...body }, Date.now(), stage);
  };
  if (!publicLookup(text))
    throw new ServiceError(
      "Use a short public search request without private details.",
    );
  const cap =
    creditEnabled() && allowModel && !/\bfree\b/i.test(text) ? 0.02 : 0;
  const candidates =
    /\b(youtube|videos?|products?|books|shopping|places|maps|podcasts?|movies|music|amazon|walmart|ebay|monid)\b/i.test(
      text,
    )
      ? await discoverReads(text, send, signal, cap)
      : undefined;
  stage("Choosing a public source");
  const plan = await chooseSource(text, signal, allowModel, candidates);
  if (plan.source === "skip")
    throw new ServiceError("No public lookup matched. Try a specific topic.");
  if (
    plan.source === "jobs" &&
    creditEnabled() &&
    !/\bfree\b/i.test(text) &&
    /\bremote\b/i.test(text) &&
    /\b(jobs?|roles?|vacancies|openings?)\b/i.test(text)
  ) {
    stage("Checking Remote OK listings via Litescrape");
    const { quote } = await send({
      action: "inspect",
      provider: "litescrape",
      endpoint: "/remoteok/jobs",
    });
    if (quote && !quote.block && quote.price && quote.price.amount <= 0.02) {
      const input = { queryParams: { q: plan.query, limit: 20, timeout: 12 } };
      const { receipt } = await send({
        action: "review",
        quote: quote.id,
        input,
      });
      if (
        receipt?.state === "review" &&
        receipt.quotedUSD === quote.price.amount
      ) {
        const result = await send({
          action: "run",
          op: receipt.op,
          input,
          approveUSD: receipt.quotedUSD,
        });
        if (result.receipt?.state === "done" && !result.receipt.rows.length) {
          stage("No Remote OK matches. Looking for other listings");
        } else if (
          result.receipt?.message !==
          "Shared credit unavailable. No provider call was made."
        )
          return result;
      }
    }
    stage("Using free web search");
  }
  if (plan.source === "catalog") {
    const result = await searchCatalog(
      candidates ?? (await discoverReads(text, send, signal, cap)),
      plan.query,
      send,
      stage,
      signal,
      cap,
      "choice" in plan ? plan.choice : undefined,
    );
    if (
      result?.receipt &&
      !(result.receipt.state === "done" && !result.receipt.rows.length) &&
      result.receipt.message !==
        "Shared credit unavailable. No provider call was made."
    )
      return result;
    stage("Trying free web results");
  }
  const domain =
    plan.source === "jobs" || plan.source === "catalog" ? "web" : plan.source;
  stage(
    "Searching " +
      { news: "news", web: "the web", research_paper: "academic papers" }[
        domain
      ],
  );
  const { quote } = await send({
    action: "inspect",
    provider: "tinyfish",
    endpoint: "/free/search",
  });
  if (!quote || quote.block || quote.price?.amount !== 0)
    throw new ServiceError(
      quote?.block || "No verified free search available.",
    );
  const input = {
    queryParams: {
      query:
        plan.source === "jobs"
          ? "remote " + plan.query + " jobs"
          : plan.source === "catalog"
            ? text.slice(0, 140)
            : plan.query,
      domain_type: domain,
    },
  };
  const { receipt } = await send({ action: "review", quote: quote.id, input });
  if (receipt?.state !== "review" || receipt.quotedUSD !== 0)
    throw new ServiceError("Could not verify free access.");
  return send({ action: "run", op: receipt.op, input, approveUSD: 0 });
}
