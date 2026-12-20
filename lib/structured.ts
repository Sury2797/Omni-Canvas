import { z } from "zod";
import { encode, field, type Block } from "./program";
export type Leaf = { path: string[]; value: number | string | boolean };
export function inspectJson(text: string) {
  if (text.length > 200000) throw Error("Paste up to 200 KB of JSON.");
  const entries: Leaf[] = [];
  const root: unknown = JSON.parse(
    text,
    (_key, value, context?: { source: string }) => {
      if (
        typeof value === "number" &&
        (!Number.isFinite(value) ||
          Math.abs(value) > Number.MAX_SAFE_INTEGER ||
          (context?.source &&
            JSON.stringify(value) !== context.source &&
            !/^\d+\.[0-9]*0$/.test(context.source)))
      )
        throw Error(
          "Quote very large or high-precision numbers before importing.",
        );
      return value;
    },
  );
  function visit(value: unknown, path: string[]) {
    if (path.length > 10) throw Error("Use up to ten levels.");
    if (value === null) return;
    if (typeof value === "object") {
      for (const [key, v] of Object.entries(value)) {
        if (
          !key.trim() ||
          Object.hasOwn(Object.prototype, key) ||
          key === "prototype"
        )
          throw Error("Unsupported field name.");
        visit(v, [...path, key]);
      }
    } else if (
      typeof value === "boolean" ||
      typeof value === "string" ||
      typeof value === "number"
    )
      entries.push({ path, value });
  }
  if (!root || typeof root !== "object")
    throw Error("Use a JSON object or array.");
  visit(root, []);
  return { entries, root };
}
export function jsonForm(text: string) {
  const { entries } = inspectJson(text);
  if (!entries.length || entries.length > 40)
    throw Error("Select an object with 1 to 40 editable fields.");
  const fields: Block[] = entries.map(({ path, value }, i) => {
    const label = path.join(" / ");
    if (label.length > 160) throw Error("Shorten the field names.");
    return field(
      "key" + i,
      label,
      typeof value === "boolean"
        ? "choice"
        : typeof value === "number"
          ? "number"
          : "text",
      false,
      typeof value === "boolean" ? "true|false" : "",
    );
  });
  return {
    code: encode(fields),
    values: Object.fromEntries(
      entries.map((l, i) => ["key" + i, String(l.value)]),
    ),
    original: text,
  };
}
export function rebuildJson(text: string, values: Record<string, string>) {
  const { entries, root } = inspectJson(text);
  entries.forEach(({ path, value }, i) => {
    const next = values["key" + i];
    if (
      next === undefined ||
      (typeof value === "boolean" && !["true", "false"].includes(next)) ||
      (typeof value === "number" &&
        (!next.trim() ||
          !Number.isFinite(+next) ||
          Math.abs(+next) > Number.MAX_SAFE_INTEGER))
    )
      throw Error("Check " + path.join(" / "));
    let obj = root as Record<string, unknown>;
    for (const k of path.slice(0, -1)) obj = obj[k] as Record<string, unknown>;
    obj[path.at(-1)!] =
      typeof value === "boolean"
        ? next === "true"
        : typeof value === "number"
          ? Number(next)
          : next;
  });
  return JSON.stringify(root, null, 2);
}
export function jsonRows(text: string) {
  const { root } = inspectJson(text);
  const items = Array.isArray(root) ? root : [root];
  if (!items.length || items.length > 2000)
    throw Error("Use 1 to 2,000 records.");
  const rows = items.map((item) => {
    if (!item || Array.isArray(item) || typeof item !== "object")
      throw Error("Each record must be an object.");
    return Object.fromEntries(
      Object.entries(item).map(([k, v]) => [
        k,
        typeof v === "string" ? v : JSON.stringify(v),
      ]),
    );
  });
  const columns = new Set(rows.flatMap(Object.keys));
  if (
    !columns.size ||
    columns.size > 50 ||
    [...columns].some((k) => k.length > 100)
  )
    throw Error("Choose up to 50 named columns of at most 100 characters.");
  return rows;
}
const parameter = z.object({
  name: z.string().min(1).max(90),
  in: z.enum(["path", "query"]),
  required: z.boolean().optional(),
  schema: z.object({
    type: z.enum(["string", "number", "integer", "boolean"]),
    enum: z.array(z.union([z.string(), z.number()])).optional(),
  }),
});
export function operations(text: string) {
  const { root } = inspectJson(text);
  const spec = z
    .object({
      openapi: z.string().startsWith("3."),
      paths: z.record(z.string(), z.record(z.string(), z.unknown())),
    })
    .parse(root);
  return Object.entries(spec.paths).flatMap(([path, routes]) =>
    Object.entries(routes)
      .filter(([method]) => /^(get|post|put|patch|delete)$/i.test(method))
      .map(([method, route]) => {
        const result = z
          .object({ parameters: z.array(parameter).default([]) })
          .safeParse(route);
        const common = z.array(parameter).safeParse(routes.parameters ?? []);
        const params =
          result.success && common.success
            ? [...common.data, ...result.data.parameters]
            : null;
        return { name: method.toUpperCase() + " " + path, params };
      }),
  );
}
