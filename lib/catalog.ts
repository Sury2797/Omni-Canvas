import type { Tool, Quote, Reply } from "./services";

// Only public search collections. A catalog description is not authorization.
export function collection({
  provider,
  endpoint,
}: Pick<Tool, "provider" | "endpoint">) {
  if (!/^(?:sft|litescrape|serpapi|crawl4ai|everyinfra)$/.test(provider))
    return;
  return /^\/(?:free\/)?(youtube|amazon|walmart|google-books|google-shopping|google-maps|google-news|arxiv|wikipedia|itunes|spotify|imdb|npm|openlibrary|ebay|etsy|yelp|books|products|videos|maps|movies|podcasts)\/search$/.exec(
    endpoint,
  )?.[1];
}

export function searchInput(quote: Pick<Quote, "inputSchema">, query: string) {
  const props = quote.inputSchema?.properties as
    | Record<string, { properties?: Record<string, { type?: string }> }>
    | undefined;
  for (const group of ["queryParams", "body"]) {
    const fields = props?.[group]?.properties;
    const key = [
      "query",
      "q",
      "keyword",
      "keywords",
      "search",
      "term",
      "search_query",
      "searchTerm",
      "search_term",
      "topic",
      "city",
      "place",
      "symbol",
      "ticker",
      "location",
      "title",
      "termQuery",
      "searchQuery",
    ].find((k) => fields?.[k]?.type === "string");
    if (key) return { [group]: { [key]: query } };
  }
}

export type Parameters = Partial<
  Record<"location" | "language" | "country" | "limit" | "year", string>
>;
export function bindSearch(
  quote: Pick<Quote, "inputSchema">,
  term: string,
  params: Parameters = {},
) {
  const input = searchInput(quote, term);
  if (!input) return;
  const [group] = Object.keys(input);
  const props = quote.inputSchema?.properties as Record<
    string,
    { properties?: Record<string, { type?: string }> }
  >;
  const fields = props[group].properties!;
  const target: Record<string, string | number> = { ...input[group] };
  for (const key of [
    "location",
    "language",
    "country",
    "year",
    "limit",
  ] as const) {
    const v = params[key]?.trim();
    if (!v || !Object.hasOwn(fields, key) || Object.hasOwn(target, key))
      continue;
    if (key === "limit" || key === "year") {
      if (!/^\d+$/.test(v)) continue;
      const n = Number(v);
      if (key === "limit" ? n < 1 || n > 50 : n < 1900 || n > 2100) continue;
      if (fields[key].type === "number" || fields[key].type === "integer")
        target[key] = n;
    } else if (fields[key].type === "string" && /^[\p{L} .'-]{1,60}$/u.test(v))
      target[key] = v;
  }
  return { [group]: target };
}

export function verifiedInput(
  quote: Pick<Quote, "inputSchema"> &
    Partial<Pick<Quote, "provider" | "endpoint">>,
  input: Record<string, unknown>,
) {
  const example = searchInput(quote, "term");
  if (!example) return;
  const [group] = Object.keys(example);
  const obj = input[group] as Record<string, unknown>;
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return;
  const term = obj[Object.keys(example[group])[0]];
  if (typeof term !== "string" || !term.trim() || term.length > 140) return;
  const bound = bindSearch(
    quote,
    term,
    Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, String(v)])),
  );
  if (!bound || group !== "queryParams") return bound;
  // Discovery can also return the built-in connectors. Retain only their
  // exact server options. The inspected schema still validates the full input.
  if (
    quote.provider === "litescrape" &&
    quote.endpoint === "/remoteok/jobs" &&
    obj.timeout === 12
  )
    bound[group].timeout = 12;
  if (
    quote.provider === "tinyfish" &&
    quote.endpoint === "/free/search" &&
    typeof obj.domain_type === "string" &&
    ["web", "news", "research_paper"].includes(obj.domain_type)
  )
    bound[group].domain_type = obj.domain_type;
  return bound;
}
export async function discoverReads(
  intent: string,
  send: (body: object) => Promise<Reply>,
  signal: AbortSignal,
  cap: number,
) {
  let tools: Tool[];
  try {
    tools =
      (await send({ action: "discover", query: intent.slice(0, 140) })).tools ??
      [];
  } catch {
    signal.throwIfAborted();
    return [];
  }
  const candidates = tools.filter(
    (t) =>
      (t.discoveredRead || collection(t)) &&
      t.price?.type === "PER_CALL" &&
      t.price.currency === "USD" &&
      t.price.amount <= cap &&
      !t.price.notes?.length &&
      !t.price.flatFee,
  );
  // Keep Monid relevance order, preferring free matches.
  candidates.sort(
    (a, b) => Number(!!a.price?.amount) - Number(!!b.price?.amount),
  );
  return candidates;
}
export async function searchCatalog(
  candidates: Tool[],
  query: string,
  send: (body: object) => Promise<Reply>,
  stage: (label: string) => void,
  signal: AbortSignal,
  cap: number,
  choice?: number,
  params?: Parameters,
) {
  const selected = choice === undefined ? undefined : candidates[choice];
  if (choice !== undefined && !selected) return;
  const ranked = selected
    ? [
        selected,
        ...candidates.filter(
          (tool) =>
            tool !== selected &&
            !!collection(selected) &&
            collection(tool) === collection(selected),
        ),
      ]
    : candidates.filter((tool) => collection(tool) || tool.price?.amount === 0);
  for (const { provider, endpoint, price } of ranked.slice(0, 3)) {
    let run;
    try {
      const { quote } = await send({ action: "inspect", provider, endpoint });
      if (
        !quote?.price ||
        quote.block ||
        quote.price.amount > cap ||
        quote.price.amount !== price?.amount
      )
        continue;
      const input = bindSearch(quote, query, params);
      if (!input) continue;
      const { receipt } = await send({
        action: "review",
        quote: quote.id,
        input,
      });
      if (
        receipt?.state !== "review" ||
        receipt.quotedUSD !== quote.price.amount
      )
        continue;
      stage(
        "Searching " +
          (collection(quote) || quote.endpoint) +
          " via " +
          quote.providerName,
      );
      run = {
        action: "run",
        op: receipt.op,
        input,
        approveUSD: receipt.quotedUSD,
      };
    } catch {
      signal.throwIfAborted();
      continue;
    }
    // After submission never try another paid endpoint, even on timeout.
    return send(run);
  }
}
