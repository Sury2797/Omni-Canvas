import { z } from "zod";
import { numberValue, profile } from "./result-layout";
import type { BoardData } from "./board";

const field = z.string().trim().min(1).max(64);
export const lens = z
  .object({
    title: z.string().trim().min(1).max(54),
    group: field,
    measures: z
      .array(
        z
          .object({
            op: z.enum([
              "count",
              "share",
              "sum",
              "mean",
              "min",
              "max",
              "ratio",
            ]),
            field: field.optional(),
            by: field.optional(),
            display: z.enum(["bar", "value"]).default("value"),
          })
          .strict(),
      )
      .min(1)
      .max(4),
  })
  .strict();
export type Lens = z.infer<typeof lens>;

export function bindLens(board: BoardData, input: unknown): Lens | undefined {
  const parsed = lens.safeParse(input);
  if (!parsed.success) return;
  const spec = parsed.data;
  const { metrics } = profile(board);
  if (
    !board.columns.includes(spec.group) ||
    !board.rows.some((r) => r.values[spec.group])
  )
    return;
  const measures = spec.measures.filter(
    ({ op, field, by }) =>
      op === "count" ||
      op === "share" ||
      (!!field &&
        metrics.includes(field) &&
        (op !== "ratio" || (!!by && metrics.includes(by)))),
  );
  if (measures.length) return { ...spec, measures };
}

export function summarize(rows: BoardData["rows"], spec: Lens) {
  const groups = new Map<string, BoardData["rows"]>();
  for (const row of rows) {
    const name = row.values[spec.group];
    if (!name) continue;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name)!.push(row);
  }
  return Array.from(groups, ([name, items]) => ({
    name,
    values: spec.measures.map(({ op, field, by }) => {
      if (op === "count") return items.length;
      if (op === "share") return (100 * items.length) / rows.length;
      const pairs = items.flatMap(({ values }) => {
        const x = numberValue(values[field!]),
          y = op === "ratio" ? numberValue(values[by!]) : 1;
        return x === undefined || y === undefined ? [] : [{ x, y }];
      });
      if (!pairs.length) return;
      const nums = pairs.map((p) => p.x);
      if (op === "min") return Math.min(...nums);
      if (op === "max") return Math.max(...nums);
      const sum = nums.reduce((a, b) => a + b, 0);
      if (op === "ratio") {
        const denom = pairs.reduce((a, b) => a + b.y, 0);
        return denom ? (100 * sum) / denom : undefined;
      }
      return op === "sum" ? sum : sum / pairs.length;
    }),
  }));
}
