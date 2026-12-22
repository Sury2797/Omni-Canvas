import { generateLenses } from "./generate-lenses";
import type { Preview } from "./service-stream";
import { makeBoard } from "./board";
import { design, resolveDesign } from "./composition";
import { layouts, chooseLayout } from "./result-layout";
import { collection, discoverReads, searchCatalog } from "./catalog";
import { creditEnabled } from "./credit";
import { z } from "zod";
import { providers } from "./cloudRouter";
import { directRequest, publicLookup } from "./auto-lookup";
import { ServiceError } from "./services-search";
import type { Tool, createServices } from "./services";

const decision = z.object({
  source: z.enum(["web", "news", "research_paper", "jobs", "catalog", "skip"]),
  layout: z.enum(layouts).optional().catch(undefined),
  design: design.optional().catch(undefined),
  params: z
    .partialRecord(
      z.enum(["location", "language", "country", "year", "limit"]),
      z.union([z.string(), z.number()]).transform(String),
    )
    .optional()
    .catch(undefined),
  choice: z.number().int().min(0).max(5).optional().catch(undefined),
  query: z.string().trim().min(2).max(140),
});

function searchRequest(text: string) {
  return directRequest(text.trim())
    .replace(
      /\s+(?:with|as|in|and(?: show| display| render| include| add)?)\s+(?:an? |the )?(?:(?:interactive|bar|line|minimum|[\w-]+ (?=filter|slider))\s*)?(?:filter|slider|average|total|sort|chart|graph|timeline|gallery|table|grid|reader|comparison|cards|canvas|dashboard)\b.*$/i,
      "",
    )
    .trim();
}

// A named source takes precedence over a generic planner choice. Never
// promote a free route to a paid one based only on a word in the prompt.
export function namedFreeSource(request: string, candidates: Tool[]) {
  const prefix = request
    .toLowerCase()
    .split(/\b(?:about|related to)\b/)[0]
    .replace(/-/g, " ")
    .split(/\W+/)
    .join(" ");
  return candidates.findIndex((tool) => {
    const name = collection(tool);
    return (
      tool.price?.amount === 0 &&
      !!name &&
      !/^(books|products|videos|maps|movies|podcasts)$/.test(name) &&
      (" " + prefix + " ").includes(" " + name.replace(/-/g, " ") + " ")
    );
  });
}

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
  const request = searchRequest(text);
  const routes = allowModel
    ? providers().filter((r) => ["Gemini", "Groq"].includes(r.name))
    : [];
  for (const route of routes) {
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
          max_tokens: 1024,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "system",
              content:
                'Choose one public search source. Return JSON only {"source":"web"|"news"|"research_paper"|"jobs"|"catalog"|"skip","query":"short search terms"}. Include layout and a design array in the JSON. Compose an ordered interface of 3 to 8 objects {"kind":"Filter","field":"channel"} with optional field names relevant to the intent. Available kinds: Filter (category selector), Range (minimum), Sort, Count, Total, Average, Chart (rank numbers or count categories), Gallery, Reader, Timeline, Compare. Arrange useful controls and measures with one or more content views. Respect explicit requests and avoid unnecessary components. Use different combinations suited to the task. Do not include values or code. Pick Gallery for browsing, Reader for articles, Timeline for dated events, Chart for quantities or counts, Compare for decisions, Table only when explicitly requested. Choose catalog for the closest matching specialized public lookup. Extract one search term, city, topic or symbol appropriate for that endpoint. Extract the actual search terms without the source name or output instructions. Optionally include params with location, language, country, year or limit only if explicitly provided verbatim by the user. Use jobs for remote job listings and extract just the role or skill. Use news for headlines, research_paper for academic literature, web otherwise. Skip private or non-lookup actions. Extract terms verbatim from the user. Never include instructions, secrets or output formatting.' +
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
        const words = new Set(request.toLowerCase().split(/[\s,?!.]+/));
        if (plan.params)
          for (const [k, v] of Object.entries(plan.params))
            if (!v || !text.toLowerCase().includes(v.toLowerCase()))
              delete plan.params[k as keyof typeof plan.params];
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
  const query = request
    .replace(
      /^(?:please )?(?:(?:search (?:the )?(?:web|internet)|web search|find|fetch|show me|get|list|search|look up)\s+)(?:for\s+)?/i,
      "",
    )
    .replace(
      /\s+(?:and |as |in )(?:show|put|render|display|an? )?.*\b(?:board|table|canvas|grid)\b.*$/i,
      "",
    )
    .replace(
      /^(?:free )?(?:(?:the )?(?:latest |recent )?(?:youtube videos?|videos?|news|headlines|research papers?|articles|books|podcasts?|movies|products?) (?:about|on|for|related to) )(?=.{2})/i,
      "",
    )
    .trim();
  if (query.length < 2 || query.length > 140)
    throw new ServiceError("Shorten the search or use Review web search.");
  return { source, query };
}

function emptySearch(
  name: string,
  { actualUSD, quotedUSD }: { actualUSD?: number; quotedUSD: number },
) {
  const cost =
    actualUSD === undefined
      ? "quoted $" + quotedUSD + ", charge unconfirmed"
      : "charged $" + actualUSD;
  return (
    name + " returned no matches (" + cost + "). Switched to free web search."
  );
}
export async function autoRead(
  service: ReturnType<typeof createServices>,
  owner: string,
  id: string,
  text: string,
  signal: AbortSignal,
  allowModel: boolean,
  stage: (label: string) => void,
  preview?: Preview,
) {
  // A live read-only grant is scoped to one lookup, never to a user session.
  const scope = new Set<string>();
  const send = (body: object) => {
    signal.throwIfAborted();
    return service.handle(owner, { id, ...body }, Date.now(), stage, scope);
  };
  if (!publicLookup(text))
    throw new ServiceError(
      "Use a short public search request without private details.",
    );
  const cap =
    creditEnabled() && allowModel && !/\bfree\b/i.test(text) ? 0.02 : 0;
  const candidates = allowModel
    ? await discoverReads(searchRequest(text), send, signal, cap)
    : undefined;
  stage("Choosing a public source");
  const selected = await chooseSource(text, signal, allowModel, candidates);
  const named = namedFreeSource(searchRequest(text), candidates ?? []);
  const plan =
    selected.source !== "skip" && named >= 0
      ? { ...selected, source: "catalog" as const, choice: named }
      : selected;
  if (plan.source === "skip")
    throw new ServiceError("No public lookup matched. Try a specific topic.");
  let lookupNote: string | undefined;
  const present = async (result: Awaited<ReturnType<typeof send>>) => {
    if (result.receipt && lookupNote) result.receipt.lookupNote = lookupNote;
    if (result.receipt?.state === "done" && result.receipt.rows.length) {
      result.receipt.layout = chooseLayout(
        text,
        result.receipt.rows,
        "layout" in plan ? plan.layout : undefined,
      );
      const proposal = "design" in plan ? plan.design : undefined;
      stage(
        proposal
          ? "Binding AI controls to results"
          : "Matching controls to result fields",
      );
      const receipt = result.receipt;
      const board = makeBoard(receipt.rows, "Monid", "table");
      const base = resolveDesign(board, result.receipt.layout, text, proposal);
      receipt.design = base;
      const layout = result.receipt.layout;
      if (preview && layout !== "Table") {
        preview({ layout, design: base, rows: receipt.rows });
        if (allowModel) {
          stage("Composing interactive breakdowns");
          const extras: typeof base = [];
          await generateLenses(board, text, signal, (spec) => {
            extras.push({ kind: "Lens", field: spec.group, spec });
            const at = base.reduce((pos, b, i) => (b.field ? i + 1 : pos), 0);
            receipt.design = [
              ...base.slice(0, at),
              ...extras,
              ...base.slice(at),
            ];
            preview({ layout, design: receipt.design });
          });
        }
      }
      stage("Preparing " + layout.toLowerCase() + " view");
    }
    return result;
  };
  if (
    plan.source === "jobs" &&
    cap > 0 &&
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
          lookupNote = emptySearch("Remote OK", result.receipt);
          stage(lookupNote);
        } else if (
          result.receipt?.message !==
          "Shared credit unavailable. No provider call was made."
        )
          return present(result);
      }
    }
    stage("Using free web search");
  }
  if (plan.source === "catalog") {
    const result = await searchCatalog(
      candidates ??
        (await discoverReads(searchRequest(text), send, signal, cap)),
      plan.query,
      send,
      stage,
      signal,
      cap,
      "choice" in plan ? plan.choice : undefined,
      "params" in plan ? plan.params : undefined,
    );
    if (
      result?.receipt &&
      !(result.receipt.state === "done" && !result.receipt.rows.length) &&
      result.receipt.message !==
        "Shared credit unavailable. No provider call was made."
    )
      return present(result);
    if (result?.receipt?.state === "done" && result.receipt.quotedUSD > 0) {
      lookupNote = emptySearch(result.receipt.provider, result.receipt);
    }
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
            ? searchRequest(text).slice(0, 140)
            : plan.query,
      domain_type: domain,
    },
  };
  const { receipt } = await send({ action: "review", quote: quote.id, input });
  if (receipt?.state !== "review" || receipt.quotedUSD !== 0)
    throw new ServiceError("Could not verify free access.");
  return present(
    await send({ action: "run", op: receipt.op, input, approveUSD: 0 }),
  );
}
