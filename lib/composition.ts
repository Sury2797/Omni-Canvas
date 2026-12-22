import { lens, bindLens } from "./lens";
import { z } from "zod";
import { numberValue, profile, type Layout } from "./result-layout";
import type { BoardData } from "./board";

export const parts = [
  "Filter",
  "Range",
  "Sort",
  "Count",
  "Total",
  "Average",
  "Chart",
  "Gallery",
  "Reader",
  "Timeline",
  "Compare",
  "Lens",
] as const;
export type Part = (typeof parts)[number];
export const design = z
  .array(
    z.object({
      kind: z.enum(parts),
      spec: lens.optional(),
      field: z.string().max(64).optional(),
    }),
  )
  .min(1)
  .max(12);
export type Design = z.infer<typeof design>;
const lists: Part[] = ["Gallery", "Reader", "Timeline", "Compare"];
export function compose(board: BoardData, layout: Layout, proposal: unknown) {
  const f = profile(board);
  const parsed = design.safeParse(proposal);
  const fallback: Design = [
    { kind: "Count" },
    { kind: "Sort" },
    { kind: layout === "Table" ? "Reader" : layout },
  ];
  if (f.source) fallback.unshift({ kind: "Filter" });
  if (f.metrics.length) fallback.splice(1, 0, { kind: "Range" });
  const blocks: Design = [];
  for (const { kind, field, spec } of parsed.success ? parsed.data : fallback) {
    if (kind === "Lens") {
      const bound = bindLens(board, spec);
      if (bound && !blocks.some((b) => b.spec?.group === bound.group))
        blocks.push({ kind, spec: bound, field: bound.group });
      continue;
    }
    const numeric = kind === "Range" || kind === "Total" || kind === "Average";
    const pool = numeric ? f.metrics : board.columns;
    const exact = pool.find(
      (k) => field && k.toLowerCase() === field.toLowerCase(),
    );
    if (numeric && field && !exact) continue;
    const key =
      exact ||
      (numeric
        ? f.metrics[0]
        : kind === "Sort"
          ? f.date || f.metrics[0] || f.title
          : kind === "Chart"
            ? f.metrics[0] || f.source || f.title
            : f.source || f.title);
    if (numeric && !key) continue;
    const target = lists.includes(kind) || kind === "Count" ? undefined : key;
    if (
      blocks.some(
        (b) => b.kind === kind && (b.field === target || kind === "Sort"),
      )
    )
      continue;
    blocks.push(target ? { kind, field: target } : { kind });
  }
  if (!blocks.some((b) => lists.includes(b.kind) || b.kind === "Chart")) {
    if (blocks.length === 12) blocks.pop();
    blocks.push({ kind: layout === "Table" ? "Reader" : layout });
  }
  return blocks.slice(0, 12);
}

// Bind explicit requests after inspection, when the provider's actual fields are known.
export function resolveDesign(
  board: BoardData,
  layout: Layout,
  text: string,
  proposal?: Design,
) {
  const blocks = compose(board, layout, proposal);
  const required: Design = [];
  const { metrics, source } = profile(board);
  const words = text.toLowerCase().replace(/[_-]/g, " ");
  for (const match of words.matchAll(
    /\b(average|mean|total|sum|minimum)\s+(?:of\s+)?(?:the\s+)?/g,
  )) {
    const tail = words.slice(match.index + match[0].length);
    const field = [...metrics]
      .sort((a, b) => b.length - a.length)
      .find((k) => {
        const name = k.toLowerCase().replace(/[_-]/g, " ");
        return tail.startsWith(name) && !/\w/.test(tail.charAt(name.length));
      });
    if (field)
      required.push({
        kind:
          match[1] === "minimum"
            ? "Range"
            : /total|sum/.test(match[1])
              ? "Total"
              : "Average",
        field,
      });
  }
  if (
    source &&
    /\bfilters?\b/.test(words) &&
    !blocks.some((b) => b.kind === "Filter")
  )
    required.push({ kind: "Filter", field: source });
  if (
    layout !== "Table" &&
    !blocks.some((b) => b.kind === layout) &&
    /\b(gallery|chart|timeline|compare|comparison|reader|grid|cards)\b/.test(
      words,
    )
  )
    required.push({ kind: layout });
  const missing = required.filter(
    (r) => !blocks.some((b) => b.kind === r.kind && b.field === r.field),
  );
  return compose(board, layout, [...missing, ...blocks].slice(0, 10));
}

export function program(blocks: Design) {
  const calls = blocks.map(({ kind }, i) => {
    if (kind === "Lens") return "DataLens(" + i + ")";
    if (lists.includes(kind)) return 'ResultList("' + kind + '")';
    if (kind === "Chart") return "ResultBars(" + i + ")";
    return "DataControl(" + i + ")";
  });
  return (
    "root = ResultView([" +
    calls.map((_, i) => "part" + i).join(", ") +
    "])\n" +
    calls.map((c, i) => "part" + i + " = " + c).join("\n")
  );
}

export type Settings = Record<number, string>;
export function applyControls(
  rows: BoardData["rows"],
  blocks: Design,
  settings: Settings,
) {
  let output = rows;
  blocks.forEach(({ kind, field }, i) => {
    const val = settings[i];
    if (!field || !val) return;
    if (kind === "Filter" || kind === "Lens")
      output = output.filter((r) => r.values[field] === val);
    if (kind === "Range")
      output = output.filter(
        (r) => (numberValue(r.values[field]) ?? -Infinity) >= Number(val),
      );
    if (kind === "Sort")
      output = [...output].sort((a, b) => {
        const left = a.values[field] || "",
          right = b.values[field] || "";
        const x = numberValue(left),
          y = numberValue(right);
        return (
          (val === "desc" ? -1 : 1) *
          (x !== undefined && y !== undefined
            ? x - y
            : left.localeCompare(right, undefined, { numeric: true }))
        );
      });
  });
  return output;
}

export function editDesign(
  text: string,
  board: BoardData,
  existing: unknown,
  layout: Layout,
) {
  const cmd =
    /^(?:please )?(add|include|remove|drop|insert|put|move) (?:a |an |the )?(?:(?:bar|numeric|minimum|dropdown) )?(filter|range|slider|sort|count|average|total|chart|graph|gallery|reader|timeline|comparison|compare)\b(.*)$/i.exec(
      text.trim(),
    );
  if (!cmd) return;
  const [, verb, raw, tail] = cmd.map((s) => s.toLowerCase());
  const aliases: Record<string, Part> = {
    slider: "Range",
    graph: "Chart",
    comparison: "Compare",
  };
  const kind = aliases[raw] || parts.find((k) => k.toLowerCase() === raw)!;
  const field = [...board.columns]
    .sort((a, b) => b.length - a.length)
    .find((k) => tail.includes(k.toLowerCase()));
  const blocks = compose(board, layout, existing);
  const keep = blocks.filter(
    (b) => b.kind !== kind || (field && b.field !== field),
  );
  if (/remove|drop/.test(verb)) return keep.length ? keep : undefined;
  const item = { kind, field };
  const next = /bottom|last|end/.test(tail) ? [...keep, item] : [item, ...keep];
  return compose(board, layout, next.slice(0, 12));
}
