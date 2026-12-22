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

export function searchInput(quote: Quote, query: string) {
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
  for (const { provider, endpoint, price } of ranked.slice(0, 2)) {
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
      const input = searchInput(quote, query);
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
