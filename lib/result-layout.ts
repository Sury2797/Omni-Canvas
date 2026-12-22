import type { BoardData } from "./board";

export const layouts = [
  "Gallery",
  "Reader",
  "Timeline",
  "Chart",
  "Compare",
  "Table",
] as const;
export type Layout = (typeof layouts)[number];

export function requestedLayout(text: string): Layout | undefined {
  if (
    /\b(table|spreadsheet|rows)\b/i.test(text) &&
    !/\b(no|without|not|instead of) (?:a )?(table|spreadsheet|rows)\b/i.test(
      text,
    )
  )
    return "Table";
  if (/\b(chart|bar graph|rankings?|ranked|histogram|plot)\b/i.test(text))
    return "Chart";
  if (/\b(timeline|chronological|newest first)\b/i.test(text))
    return "Timeline";
  if (/\b(compare|comparison|side by side|side-by-side)\b/i.test(text))
    return "Compare";
  if (/\b(gallery|cards|grid|playlist)\b/i.test(text)) return "Gallery";
  if (/\b(reader|reading list|digest|feed)\b/i.test(text)) return "Reader";
}

export function viewCommand(text: string) {
  if (
    !/^(?:(?:please|now) )?(?:(?:switch|change|turn|convert|show|view|make|render|display)(?: (?:this|it|these|the|results|data|canvas|board|view)){0,3} (?:as |into |to |in )?)?(?:a |an )?(?:bar |ranked )?(?:chart|timeline|gallery|cards|reader|table|spreadsheet|comparison|compare|grid)(?: view)?[.!]?$/i.test(
      text,
    )
  )
    return;
  return requestedLayout(text);
}

export function chooseLayout(
  text: string,
  rows: Record<string, string>[],
  suggestion?: Layout,
): Layout {
  const explicit = requestedLayout(text);
  if (explicit) return explicit;
  const keys = Object.keys(rows[0] ?? {});
  if (/\b(video|videos|youtube|products|movies|places)\b/i.test(text))
    return "Gallery";
  if (suggestion && suggestion !== "Table") return suggestion;
  if (keys.some((k) => /^(snippet|summary|abstract|description)$/i.test(k)))
    return "Reader";
  return "Gallery";
}

export function numberValue(text: string) {
  const s = text?.trim();
  if (!s || !/^[-+]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/.test(s)) return;
  const n = Number(s.replaceAll(",", ""));
  return Number.isFinite(n) ? n : undefined;
}

export function profile(board: BoardData) {
  const { columns, rows } = board;
  const find = (re: RegExp) =>
    columns.find((k) => re.test(k) && rows.some((r) => r.values[k]));
  const title =
    find(/^(title|name|product|headline|position|job|label|item)$/i) ||
    columns[0];
  const source = find(
    /^(channel|author|company|brand|site_name|publisher|category|source|location)$/i,
  );
  const date = find(
    /^(date|postedAt|publishedAt|published|posted|time|timestamp|released|year|release date|published_at)$/i,
  );
  const link = find(/^(url|link|website|sourceUrl|videoUrl)$/i);
  const summary = find(/^(snippet|summary|abstract|description|text|body)$/i);
  const metrics = columns.filter(
    (k) =>
      !/(^id$|_id$|url|phone|position|^year$)/i.test(k) &&
      rows.some((r) => numberValue(r.values[k]) !== undefined),
  );
  return { title, source, date, link, summary, metrics };
}
