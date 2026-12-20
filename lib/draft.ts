import { z } from "zod";
import { encode, readProgram, type Block, type Values } from "./program";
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
  return Object.fromEntries(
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
        b.condition
      )
        return [];
      return [[field.id, saved.values[field.id]]];
    }),
  );
}
// Only complete, individually validated statements can reach the provisional surface.
export function previewFields(text: string) {
  const blocks: Block[] = [],
    seen = new Set<string>();
  for (const line of text.split("\n").slice(0, -1)) {
    const key = line
      .trim()
      .match(/^(\w+)\s*=\s*(?:Field|TextBlock|Formula|Bars)\(/)?.[1];
    if (!key || seen.has(key)) continue;
    try {
      const dependent = /=\s*(Formula|Bars)\(/.test(line);
      const previous =
        dependent && blocks.length
          ? encode(blocks).split("\n").slice(1).join("\n") + "\n"
          : "";
      const ids = dependent ? [...seen, key].join(",") : key;
      const field = readProgram(
        "root = Sheet([" + ids + "])\n" + previous + line,
      ).at(-1)!;
      if (
        field.type === "Field" &&
        (field.props.condition || field.props.kind === "file")
      )
        continue;
      if (
        field.type === "TextBlock" &&
        field.props.effect &&
        blocks.some((b) => b.type === "TextBlock" && b.props.effect)
      )
        continue;
      if (
        field.type === "TextBlock" &&
        field.props.effect &&
        ["deck", "action", "media"].includes(effects[field.props.effect])
      )
        continue;
      blocks.push(field);
      seen.add(key);
    } catch {
      continue;
    }
    if (blocks.length === 40) break;
  }
  return blocks.length ? encode(blocks) : "";
}

// Show text while its JSON string is still arriving. It is always rendered as plain text.
export function streamingText(raw: string) {
  const line = raw.trimEnd().split("\n").at(-1);
  const match = line?.match(
    /^\s*\w+\s*=\s*(?:TextBlock|Ask)\(\s*"((?:[^"\\]|\\.)*)\\?$/,
  );
  if (!match) return "";
  try {
    return String(JSON.parse('"' + match[1] + '"')).slice(0, 1600);
  } catch {
    return "";
  }
}
