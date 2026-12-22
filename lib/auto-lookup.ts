// Only direct public lookups qualify. A saved canvas or model output cannot issue a command.
export function directRequest(text: string) {
  return text.replace(
    /^(?:build|create|generate) (?:an? )?(?:interactive )?(gallery|timeline|chart|dashboard|comparison|reader) (?:of|showing|using) (?:the )?(?=(?:free |public |latest |current |recent |live |monid\b))/i,
    "Find ",
  );
}
export function publicLookup(raw: string) {
  const text = directRequest(
    raw.trim().replace(/^(?:(?:can|could|would) you )?(?:please )?/i, ""),
  );
  if (
    text.length < 6 ||
    text.length > 220 ||
    /[\n@{}<>]|https?:|(?:\d[ -]?){9}|\b(?:my|private|personal|account|password|confidential|secret|token|api key|credential|email|address|phone|passport|bank|credit card|kyc|social security|username|login|wallet|private key|contacts?|people|passwords?|credentials?|access key|api_key|bearer|send|post|publish|upload|schedule|track|monitor|buy|purchase|book|delete|cancel|never|don’t|don't|do not|without|not|offline|local|mock|sample|example|template|simulate|build|design|generate|create|widget|app|calculator|search tool|search engine|search box|form|files?|workspace|canvas data)\b/i.test(
      text,
    )
  )
    return false;
  return /^(?:(?:find|show(?: me)?|fetch|get|list|give me|look up|search(?: for)?|research|compare|what(?:'s| is| are))\b.*\b(?:flights?|hotels?|restaurants?|events?|trains?|stocks?|companies|scores?|listings?|rentals?|reviews?|headlines|datasets?|public records|videos?|youtube|products?|places|books|maps|podcasts?|movies|music|amazon|walmart|ebay|weather|forecast|prices?|latest|recent|today|current|news|headlines|online|on the web|web results|public sources?|research papers?|studies|articles|public data|monid|remote(?: [\w+#.-]+){0,5} (?:jobs?|roles?|vacancies|openings?)|live prices?)\b|(?:search (?:the )?(?:web|internet)|web search|search for|search monid|look online|use monid to (?:find|search|look up)|latest news|news about|research papers on)\b)/i.test(
    text,
  );
}
// Transient tickets are consumed once, including under React Strict Mode.
const tickets = new Map<string, { query: string; until: number }>();
export function armLookup(id: string, query: string) {
  if (!publicLookup(query)) return;
  const now = Date.now();
  for (const [key, t] of tickets) if (t.until <= now) tickets.delete(key);
  tickets.set(id, { query, until: now + 30000 });
}
export function takeLookup(id: string, query: string) {
  const ticket = tickets.get(id);
  tickets.delete(id);
  return ticket?.query === query && ticket.until > Date.now();
}
