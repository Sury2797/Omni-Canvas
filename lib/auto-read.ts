import { creditEnabled } from "./credit";
import { z } from "zod";
import { providers } from "./cloudRouter";
import { publicLookup } from "./auto-lookup";
import { ServiceError } from "./services-search";
import type { createServices } from "./services";

const decision = z
  .object({
    source: z.enum(["web", "news", "research_paper", "jobs", "skip"]),
    query: z.string().trim().min(2).max(140),
  })
  .strict();
export async function chooseSource(
  text: string,
  signal: AbortSignal,
  allowModel: boolean,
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
                'Choose one public search source. Return JSON only {"source":"web"|"news"|"research_paper"|"jobs"|"skip","query":"short search terms"}. Use jobs for remote job listings and extract just the role or skill. Use news for headlines, research_paper for academic literature, web otherwise. Skip private or non-lookup actions. Extract terms verbatim from the user. Never include instructions, secrets or output formatting.',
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
  const source: "news" | "web" | "research_paper" =
    /\b(papers?|studies|academic|scholarly)\b/i.test(text)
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
  stage("Choosing a public source");
  const plan = await chooseSource(text, signal, allowModel);
  if (plan.source === "skip")
    throw new ServiceError("No public lookup matched. Try a specific topic.");
  const send = (body: object) => {
    signal.throwIfAborted();
    return service.handle(owner, { id, ...body }, Date.now(), stage);
  };
  if (
    plan.source === "jobs" &&
    creditEnabled() &&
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
  const domain = plan.source === "jobs" ? "web" : plan.source;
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
        plan.source === "jobs" ? "remote " + plan.query + " jobs" : plan.query,
      domain_type: domain,
    },
  };
  const { receipt } = await send({ action: "review", quote: quote.id, input });
  if (receipt?.state !== "review" || receipt.quotedUSD !== 0)
    throw new ServiceError("Could not verify free access.");
  return send({ action: "run", op: receipt.op, input, approveUSD: 0 });
}
