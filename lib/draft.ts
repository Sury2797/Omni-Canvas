import { z } from "zod";
import { cleanAnswers, encode, readProgram, type Block, type Values } from "./program";
import { effects } from "./effects";
export type PendingAnswers = {
  tab: string;
  request: string;
  schema: string;
  values: Values;
};
const checkpointSchema = z.object({
  tab: z.string(),
  request: z.string().min(1).max(4000),
  schema: z.string().max(20000),
  values: z.record(z.string(), z.string().max(20000)),
  expires: z.number(),
});
function draftKey(project: string, tab: string) {
  return "omni.generation." + project + "." + tab;
}
export function storePending(
  project: string,
  tab: string,
  answers?: PendingAnswers,
) {
  try {
    const key = draftKey(project, tab);
    if (answers)
      sessionStorage.setItem(
        key,
        JSON.stringify({ ...answers, expires: Date.now() + 3600000 }),
      );
    else sessionStorage.removeItem(key);
  } catch {
    /* The in-memory copy still works when browser storage is unavailable. */
  }
}
export function readPending(
  project: string,
  tab: string,
): PendingAnswers | undefined {
  try {
    const raw = sessionStorage.getItem(draftKey(project, tab));
    if (!raw) return;
    const result = checkpointSchema.parse(JSON.parse(raw));
    if (result.tab !== tab || result.expires <= Date.now()) throw Error();
    if (
      readProgram(result.schema).some(
        (b) => b.type === "Field" && b.props.kind === "file",
      )
    )
      throw Error();
    return result;
  } catch {
    storePending(project, tab);
  }
}
export function resumeAnswers(
  saved: PendingAnswers | undefined,
  tab: string,
  request: string,
  code: string,
): Values {
  if (
    !saved ||
    saved.tab !== tab ||
    saved.request !== request ||
    !saved.schema ||
    !code
  )
    return {};
  const before = readProgram(saved.schema);
  const retained = Object.fromEntries(
    readProgram(code).flatMap((field) => {
      if (field.type !== "Field" || !Object.hasOwn(saved.values, field.id))
        return [];
      const old = before.find((b) => b.id === field.id);
      if (old?.type !== "Field") return [];
      const a = old.props,
        b = field.props;
      if (
        a.label !== b.label ||
        a.kind !== b.kind ||
        a.options !== b.options ||
        a.control !== b.control ||
        b.kind === "file" ||
        (a.condition || "") !== (b.condition || "")
      )
        return [];
      return [[field.id, saved.values[field.id]]];
    }),
  );
  return cleanAnswers(code, retained);
}
// For standalone statement previews (without a root), synthesize a safe order.
export function previewFields(text: string) {
  const complete = text.slice(0, text.lastIndexOf("\n") + 1);
  if (/^root\s*=/m.test(complete)) return previewProgram(complete).schema;
  const ids = [
    ...new Set(Array.from(complete.matchAll(/^(\w+)\s*=/gm), (m) => m[1])),
  ];
  return previewProgram("root = Sheet([" + ids.join(",") + "])\n" + complete)
    .schema;
}

function previewable(b: Block) {
  if (b.type === "Field" && b.props.kind === "file") return false;
  return (
    b.type !== "TextBlock" ||
    !b.props.effect ||
    !["action", "media", "deck"].includes(effects[b.props.effect])
  );
}

// Merge only complete statements, in the order declared by Sheet. A base
// provides dependencies for edits without exposing answers to the model.
export function previewProgram(text: string, base = "") {
  const patch = new Map<string, string>();
  const original = new Map<string, string>();
  for (const line of base.split("\n")) {
    const m = line.trim().match(/^(\w+)\s*=\s*(.+)$/);
    if (m) original.set(m[1], m[2]);
  }
  for (const line of text.split("\n").slice(0, 42)) {
    const m = line.trim().match(/^(\w+)\s*=\s*(.+\)|null)$/);
    if (m && !patch.has(m[1])) patch.set(m[1], m[2]);
  }
  const root = patch.get("root") ?? original.get("root");
  const order =
    root
      ?.match(/^Sheet\(\s*\[([\w,\s]+)\]\s*\)$/)?.[1]
      .split(",")
      .map((k) => k.trim()) ?? [];
  const empty = { schema: "", ready: 0, total: 0 };
  if (
    !order.length ||
    order.length > 40 ||
    new Set(order).size !== order.length
  )
    return empty;
  const declared = order.flatMap((id) => {
    const stmt = patch.get(id) ?? original.get(id);
    return stmt && stmt !== "null" ? [[id, stmt]] : [];
  });
  // A normal in-order stream needs a single validation per frame.
  if (declared.length) {
    try {
      const parsed = readProgram(
        "root = Sheet([" +
          declared.map(([id]) => id).join(",") +
          "])\n" +
          declared.map(([id, stmt]) => id + " = " + stmt).join("\n"),
      );
      if (parsed.every(previewable)) {
        const ready = parsed.filter((b) => patch.has(b.id)).length;
        if (base && !ready && !patch.has("root")) return empty;
        return {
          schema: encode(parsed),
          ready,
          total: base ? 0 : order.length,
        };
      }
    } catch {
      /* Render the valid subset when dependencies arrive out of order. */
    }
  }
  const blocks: Block[] = [];
  let ready = 0;
  for (const id of order) {
    const statement = patch.get(id) ?? original.get(id);
    if (!statement || statement === "null") continue;
    try {
      const prefix = blocks.length
        ? encode(blocks).split("\n").slice(1).join("\n") + "\n"
        : "";
      const proposed = readProgram(
        "root = Sheet([" +
          [...blocks.map((b) => b.id), id].join(",") +
          "])\n" +
          prefix +
          id +
          " = " +
          statement,
      ).at(-1)!;
      if (!previewable(proposed)) continue;
      blocks.push(proposed);
      if (patch.has(id)) ready++;
    } catch {
      /* A dependency may still be in flight. */
    }
  }
  if (!blocks.length || (base && !ready && !patch.has("root"))) return empty;
  return { schema: encode(blocks), ready, total: base ? 0 : order.length };
}

// Show text while its JSON string is still arriving. It is always rendered as plain text.
export function streamingText(raw: string) {
  const line = raw.trimEnd().split("\n").at(-1);
  const match = line?.match(
    /^\s*\w+\s*=\s*(?:TextBlock|Ask|Section|Field|Formula|Meter|Compose|Log|DataGrid|Plot|Lookup|Transcript|Chart|Bars|Border)\(\s*"((?:[^"\\]|\\.)*)\\?$/,
  );
  if (!match) return "";
  try {
    return String(JSON.parse('"' + match[1] + '"')).slice(0, 1600);
  } catch {
    return "";
  }
}
