import { z } from "zod";
import { mergeStatements } from "@openuidev/lang-core";

import { effects, type Effect } from "./effects";
import {
  evaluate,
  wantsCalculator,
  route,
  isCreation,
  needsGoal,
  requestIntent,
} from "./local";
export const controlTypes = {
  BellToggle: "checkbox",
  OptionWheel: "choice",
  AgentRelay: "choice",
  GhostComplete: "text",
  MentionDeck: "text",
  TimeWheel: "text",
  TrimRange: "text",
  ChapterRail: "number",
  GlideSelect: "choice",
  JellyRadio: "choice",
  RubberSegment: "choice",
  PeekRating: "number",
  SpringCheck: "checkbox",
  SquishSwitch: "checkbox",
  CometDial: "number",
  ElasticSlider: "number",
  WakeSlider: "number",
  SloshGauge: "number",
  ScrubField: "number",
  PulseHeart: "checkbox",
  CurvedInput: "text",
  CodeSlots: "text",
} as const;
const visual = z.enum(
  (Object.keys(effects) as Effect[]).filter((k) => effects[k] !== "input"),
);
export function requestedEffect(text: string): Effect | undefined {
  return requestedEffects(text)[0];
}
export function requestedEffects(text: string) {
  const words = text.toLowerCase().split(/[^a-z0-9]+/);
  return (Object.keys(effects) as Effect[])
    .sort((a, b) => b.length - a.length)
    .filter((k) =>
      words.some((_, i) =>
        [1, 2, 3, 4].some(
          (n) => words.slice(i, i + n).join("") === k.toLowerCase(),
        ),
      ),
    );
}
// Only resolve explicit design nouns here. Larger requests stay with the task router.
const controlsByIntent: [RegExp, keyof typeof controlTypes][] = [
  [/\b(?:time picker|time wheel)\b/i, "TimeWheel"],
  [/\b(?:star rating|rating scale|rating field)\b/i, "PeekRating"],
  [/\b(?:notification toggle|alert switch)\b/i, "BellToggle"],
  [/\b(?:radio group|radio buttons)\b/i, "JellyRadio"],
  [/\b(?:segmented control|segment picker)\b/i, "RubberSegment"],
  [/\b(?:step slider|number slider)\b/i, "ElasticSlider"],
  [/\b(?:verification code|code entry)\b/i, "CodeSlots"],
  [/\b(?:check box|checkbox)\b/i, "SpringCheck"],
];
export function controlFor(text: string) {
  const explicit = requestedEffect(text.replace(/["“][^"”]*["”]/g, ""));
  if (explicit && Object.hasOwn(controlTypes, explicit))
    return explicit as keyof typeof controlTypes;
  return controlsByIntent.find(([pattern]) => pattern.test(text))?.[1];
}
export function designedField(text: string, id: string) {
  const control = controlFor(text);
  if (!control) return;
  const quoted = Array.from(text.matchAll(/["“]([^"”]{1,160})["”]/g), (m) =>
    m[1].trim(),
  ).filter(Boolean);
  const label =
    quoted[0] ||
    text
      .replace(/^(?:add|create|make|show|use)\s+(?:an?\s+)?/i, "")
      .replace(/\s+(?:field|question)$/i, "")
      .trim();
  if (!label || label.length > 160) return;
  const [block] = readProgram(designProgram(control, label));
  if (block.type !== "Field") return;
  const choices = [
    ...new Set(
      quoted
        .slice(1)
        .flatMap((s) => s.split("|"))
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
  if (
    choices.length > 1 &&
    choices.join("|").length <= 700 &&
    ["choice", "text"].includes(block.props.kind)
  )
    block.props.options = choices.join("|");
  block.id = id;
  block.props.required = /\brequired\b/i.test(text);
  return block;
}
export function designProgram(name: Effect, title: string) {
  if (Object.hasOwn(controlTypes, name)) {
    const control = name as keyof typeof controlTypes;
    return encode([
      {
        id: "entry",
        type: "Field",
        props: {
          label: title,
          kind: controlTypes[control],
          required: false,
          options:
            controlTypes[control] === "choice"
              ? "Low|Medium|High"
              : control === "MentionDeck" || control === "GhostComplete"
                ? title
                : "",
          condition: "",
          control,
        },
      },
    ]);
  }
  return encode([
    { id: "heading", type: "TextBlock", props: { text: title, effect: name } },
  ]);
}
const label = z.string().trim().min(1).max(160);
export const fieldSchema = z.object({
  label,
  kind: z.enum([
    "text",
    "email",
    "number",
    "date",
    "choice",
    "checkbox",
    "long",
    "file",
  ]),
  required: z.boolean(),
  options: z.string().max(700),
  condition: z.string().max(800).optional(),
  control: z
    .enum(Object.keys(controlTypes) as (keyof typeof controlTypes)[])
    .optional(),
});
export const textSchema = z.object({
  text: z.string().min(1).max(1600),
  effect: visual.optional(),
});
export const formulaSchema = z.object({
  label,
  expression: z.string().regex(/^[a-zA-Z0-9_+*/(),.^ -]{1,200}$/),
});
const barSchema = z.object({ label, references: z.string().max(480) });
const chartSchema = barSchema.extend({
  kind: z.enum(["line", "donut", "columns"]),
});
const borderSchema = z.object({
  label,
  style: z.enum(["solid", "dashed", "double"]),
});
const plotSchema = z.object({
  label,
  axis: label,
  expression: formulaSchema.shape.expression,
  start: label,
  end: label,
});
export type PlotSpec = z.infer<typeof plotSchema>;
const sectionSchema = z.object({ label, layout: z.enum(["stack", "columns"]) });
const meterSchema = z.object({ label, value: label, target: label });
const composeSchema = z.object({
  label,
  pattern: z.string().trim().min(1).max(1500),
});
const logSchema = z.object({ label, references: z.string().max(480) });
export const lookupSchema = z.object({
  label,
  source: z.enum([
    "videos",
    "links",
    "weather",
    "github",
    "rates",
    "papers",
    "youtube",
  ]),
  query: z.string().trim().min(2).max(120),
});
const transcriptSchema = z.object({ label });
export const components = {
  Transcript: {
    props: transcriptSchema,
    description:
      'Transcript("title") lets users select a local audio or video file to transcribe, search and export captions on-device. Never claim access to remote audio or guess the transcript.',
  },
  Lookup: {
    props: lookupSchema,
    description:
      'Lookup("label","source","public query") lets the user run a search. Use "{fieldId}" or combine up to four earlier public text, number or choice Fields, e.g. "{subject} in {region}". Choose videos for Internet Archive movies, links for Wikipedia, papers for Crossref, weather for a city, github for repositories, rates for a base currency code, youtube for a YouTube search link or a user-provided YouTube video URL. Never guess video IDs. Never include personal data or credentials.',
  },
  Border: {
    props: borderSchema,
    description:
      'A labeled divider between groups. Use Border("label","solid"), "dashed" or "double" for meaningful separation.',
  },
  Chart: {
    props: chartSchema,
    description:
      'Live labeled chart. Chart("title","id1|id2|id3","line") uses 2 to 10 earlier numeric fields or formulas in order. Choose "donut" for nonnegative parts of a total, "line" for ordered readings or "columns" for comparisons.',
  },
  Plot: {
    props: plotSchema,
    description:
      "Live function graph with a movable probe. Arguments are five strings: vertical label with unit, horizontal label with unit, expression in x, lower bound, upper bound. Use x only as the independent variable, never a field ID. Bounds are numbers or earlier numeric IDs. Use earlier numeric fields for adjustable parameters. Same math as Formula except pick. No external data.",
  },
  Section: {
    props: sectionSchema,
    description:
      'A named group. Use "columns" for compact related controls or "stack" for long content. Applies up to the next Section.',
  },
  Meter: {
    props: meterSchema,
    description:
      "Show progress. Value is an earlier numeric ID. Target is another numeric ID or a positive constant in quotes. Use the same units.",
  },
  Compose: {
    props: composeSchema,
    description:
      "Live copyable text output. Pattern uses {id} placeholders for earlier fields and formulas, no markup or code.",
  },
  Log: {
    props: logSchema,
    description:
      "A local save button and history. Label the action and supply pipe-separated earlier field or formula IDs. Store a snapshot only on click. At most one Log.",
  },
  Field: {
    props: fieldSchema,
    description:
      "Editable field. Options are pipe-separated for choice fields. For file use local text documents only. Optional final condition is an earlier choice field ID, =, and pipe-separated allowed choices.",
  },
  TextBlock: {
    props: textSchema,
    description:
      "A short explanation or heading. Optional second argument is the requested visual treatment.",
  },
  Formula: {
    props: formulaSchema,
    description:
      "Live result. Expression references earlier numeric fields or formulas by ID. Allow + - * / ^ parentheses, sqrt, abs, round, floor, ceil, min(a,b), max(a,b), pow(a,b). For a choice use pick(choiceId, value1, value2, ...) with one number per option in order. No IF, equality or strings. Include units in the label.",
  },
  Bars: {
    props: barSchema,
    description:
      "Compare 2 to 10 earlier numeric fields or formulas of the same unit. Use a pipe-separated string of their IDs.",
  },
};
// These terminal statements are handled by the workspace only after full validation.
export const directives = {
  Ask: {
    props: z.object({
      question: z.string().trim().min(2).max(340),
      options: z.string().max(360),
    }),
    description:
      "One necessary clarification. Offer short pipe-separated alternatives, or an empty string for a typed reply.",
  },
  DataGrid: {
    props: z.object({ title: label, columns: z.string().min(1).max(1200) }),
    description:
      "New editable multi-row tracker or table. Supply relevant pipe-separated column names. Starts empty.",
  },
  OpenTool: {
    props: z.object({
      kind: z.enum([
        "jobs",
        "research",
        "monid",
        "pages",
        "files",
        "room",
        "mail",
        "studio",
        "scene",
        "inventory",
        "note",
        "checklist",
      ]),
      query: z.string().trim().min(1).max(2000),
    }),
    description:
      "Use as the ONLY statement inside the Sheet. room handles video comparison, captions and audio. scene is for physics, studio for image editing, files for local conversions, mail for drafts, pages for public page reads, research for public sources, monid for explicit Monid provider discovery with a short search query. Pass the actual request, never placeholders. Does not authorize execution.",
  },
};
export type Block = { id: string } & (
  | { type: "Chart"; props: z.infer<typeof chartSchema> }
  | { type: "Transcript"; props: z.infer<typeof transcriptSchema> }
  | { type: "Lookup"; props: z.infer<typeof lookupSchema> }
  | { type: "Border"; props: z.infer<typeof borderSchema> }
  | { type: "Plot"; props: PlotSpec }
  | { type: "Section"; props: z.infer<typeof sectionSchema> }
  | { type: "Meter"; props: z.infer<typeof meterSchema> }
  | { type: "Compose"; props: z.infer<typeof composeSchema> }
  | { type: "Log"; props: z.infer<typeof logSchema> }
  | { type: "Field"; props: z.infer<typeof fieldSchema> }
  | { type: "TextBlock"; props: z.infer<typeof textSchema> }
  | { type: "Formula"; props: z.infer<typeof formulaSchema> }
  | { type: "Bars"; props: z.infer<typeof barSchema> }
);
export type Values = Record<string, string>;
function requireValid(condition: unknown): asserts condition {
  if (!condition)
    throw Error(
      "Invalid layout or field. The last working version is unchanged.",
    );
}
const validId = (s: string) =>
  /^[a-z][a-z0-9_]{0,36}$/i.test(s) &&
  !Object.hasOwn(Object.prototype, s) &&
  !["root", "prototype", "null", "true", "false"].includes(s);
function lines(code: string) {
  requireValid(code.length <= 20000);
  const entries = new Map<string, string>();
  for (const line of code
    .trim()
    .split(/\r?\n/)
    .filter((x) => x.trim())) {
    const m = line.trim().match(/^([a-zA-Z][\w]*)\s*=\s*(.+)$/);
    requireValid(m && (m[1] === "root" || validId(m[1])) && !entries.has(m[1]));
    entries.set(m[1], m[2]);
  }
  requireValid(entries.size <= 41);
  return entries;
}
function parseBlock(id: string, statement?: string): Block {
  const m = statement?.match(
    /^(Field|TextBlock|Formula|Bars|Chart|Lookup|Transcript|Border|Meter|Section|Compose|Log|Plot)\((.*)\)$/,
  );
  requireValid(m);
  const args: unknown[] = JSON.parse("[" + m[2] + "]");
  if (
    m[1] === "Transcript" ||
    m[1] === "Lookup" ||
    m[1] === "Chart" ||
    m[1] === "Border" ||
    m[1] === "Plot" ||
    m[1] === "Section" ||
    m[1] === "Log" ||
    m[1] === "Compose" ||
    m[1] === "Meter"
  ) {
    const keys = Object.keys(components[m[1]].props.shape);
    requireValid(keys.length === args.length);
    const input = Object.fromEntries(keys.map((key, i) => [key, args[i]]));
    switch (m[1]) {
      case "Transcript":
        return { id, type: m[1], props: transcriptSchema.parse(input) };
      case "Lookup":
        return { id, type: m[1], props: lookupSchema.parse(input) };
      case "Chart":
        return { id, type: m[1], props: chartSchema.parse(input) };
      case "Border":
        return { id, type: m[1], props: borderSchema.parse(input) };
      case "Plot":
        return { id, type: m[1], props: plotSchema.parse(input) };
      case "Section":
        return { id, type: m[1], props: sectionSchema.parse(input) };
      case "Meter":
        return { id, type: m[1], props: meterSchema.parse(input) };
      case "Compose":
        return { id, type: m[1], props: composeSchema.parse(input) };
      case "Log":
        return { id, type: m[1], props: logSchema.parse(input) };
    }
  }
  if (m[1] === "Field") {
    requireValid(args.length >= 4 && args.length <= 6);
    const props = fieldSchema.parse({
      label: args[0],
      kind: args[1],
      required: args[2],
      options: args[3],
      ...(args.length >= 5 ? { condition: args[4] } : {}),
      ...(args.length === 6 ? { control: args[5] } : {}),
    });
    if (props.control)
      requireValid(
        controlTypes[props.control] === props.kind &&
          effects[props.control] === "input",
      );
    if (props.kind === "choice")
      requireValid(
        new Set(
          props.options
            .split("|")
            .map((v) => v.trim())
            .filter(Boolean),
        ).size >= 2,
      );
    return { id, type: "Field", props };
  }
  if (m[1] === "Bars") {
    requireValid(args.length === 2);
    return {
      id,
      type: "Bars",
      props: barSchema.parse({ label: args[0], references: args[1] }),
    };
  }
  if (m[1] === "Formula") {
    requireValid(args.length === 2);
    return {
      id,
      type: "Formula",
      props: formulaSchema.parse({ label: args[0], expression: args[1] }),
    };
  }
  requireValid(args.length === 1 || args.length === 2);
  const props = textSchema.parse({
    text: args[0],
    ...(args.length === 2 ? { effect: args[1] } : {}),
  });
  if (props.effect) requireValid(props.text.length <= 100);
  return { id, type: "TextBlock", props };
}
const publicField = /\{(\w+)\}/g;

export function publicQuery(template: string, values: Values) {
  if (!template.includes("{")) return undefined;
  let complete = true;
  const text = template.replace(publicField, (_, id: string) => {
    const value = Object.hasOwn(values, id) ? values[id]?.trim() : "";
    if (!value) complete = false;
    return value || "";
  });
  return complete ? text : "";
}

export function readProgram(code: string, { editing = false } = {}): Block[] {
  const entries = lines(code);
  const root = entries.get("root")?.match(/^Sheet\(\s*\[([\w,\s]+)\]\s*\)$/);
  requireValid(root);
  const keys = root[1].split(",").map((k) => k.trim());
  requireValid(
    new Set(keys).size === keys.length && entries.size === keys.length + 1,
  );
  const numeric: Record<string, number> = {},
    choices = new Map<string, string[]>();
  const available = new Set<string>();
  const terms = new Map<string, boolean>();
  let transcript = false;
  let decorated = false,
    logged = false;
  let plots = 0,
    lookups = 0;
  return keys.map((key) => {
    requireValid(validId(key));
    const block = parseBlock(key, entries.get(key));
    if (block.type === "Transcript") {
      requireValid(!transcript);
      transcript = true;
    }
    if (
      block.type === "Field" &&
      ["text", "choice", "number"].includes(block.props.kind) &&
      !block.props.condition
    ) {
      const privateInput =
        block.props.control === "CodeSlots" ||
        /\b(?:password|passcode|secrets?|credentials?|tokens?|api[ _-]?key|credit card|security code|verification code|one[ -]?time code|otp|e-?mail|phone number)\b|^phone$/i.test(
          block.props.label,
        );
      terms.set(key, !privateInput);
    }
    if (block.type === "Lookup") {
      requireValid(++lookups <= 4);
      const query = block.props.query;
      if (/[{}]/.test(query)) {
        const refs = Array.from(query.matchAll(publicField), (m) => m[1]);
        requireValid(
          refs.length > 0 &&
            refs.length <= 4 &&
            refs.every((id) => terms.has(id)) &&
            !/[{}]/.test(query.replace(publicField, "")),
        );
        if (refs.some((id) => !terms.get(id))) {
          // An older saved tool can still open without exposing a private input.
          if (editing) throw Error("Choose a public input for this search.");
          return {
            id: key,
            type: "TextBlock",
            props: {
              text: "Search disabled. This field may contain private information.",
            },
          };
        }
      }
    }
    if (block.type === "Plot") {
      const { expression, start, end } = block.props;
      requireValid(
        ++plots <= 4 &&
          !Object.hasOwn(numeric, "x") &&
          /\bx\b/.test(expression),
      );
      for (const bound of [start, end])
        requireValid(
          Object.hasOwn(numeric, bound) ||
            (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(bound) &&
              Number.isFinite(Number(bound))),
        );
      requireValid(start !== end && !(Number(start) >= Number(end)));
      evaluate(expression, { ...numeric, x: 1 });
    }
    if (block.type === "Meter") {
      const { value, target } = block.props;
      requireValid(
        Object.hasOwn(numeric, value) &&
          value !== target &&
          (Object.hasOwn(numeric, target) ||
            (/^\d+(\.\d+)?$/.test(target) &&
              Number(target) > 0 &&
              Number.isFinite(Number(target)))),
      );
    }
    if (block.type === "Log") {
      const refs = block.props.references.split("|").map((k) => k.trim());
      requireValid(
        !logged &&
          refs.length <= 12 &&
          new Set(refs).size === refs.length &&
          refs.every((k) => available.has(k)),
      );
      block.props.references = refs.join("|");
      logged = true;
    }
    if (block.type === "Compose") {
      const ids = Array.from(
        block.props.pattern.matchAll(/\{(\w+)\}/g),
        (m) => m[1],
      );
      requireValid(
        ids.length > 0 &&
          ids.length <= 32 &&
          ids.every((k) => available.has(k)) &&
          !/[{}]/.test(block.props.pattern.replace(/\{\w+\}/g, "")),
      );
    }
    if (
      (block.type === "Field" && block.props.kind !== "file") ||
      block.type === "Formula"
    )
      available.add(key);
    if (block.type === "TextBlock" && block.props.effect) {
      requireValid(!decorated);
      decorated = true;
    }
    if (block.type === "Field") {
      const { condition, kind, options } = block.props;
      if (condition) {
        const split = condition.indexOf("="),
          source = choices.get(condition.slice(0, split));
        requireValid(
          split > 0 &&
            source &&
            condition
              .slice(split + 1)
              .split("|")
              .every((v) => v && source.includes(v)),
        );
      }
      if (kind === "choice") choices.set(key, options.split("|"));
      if (kind === "checkbox") choices.set(key, ["Yes"]);
    }
    if (block.type === "Field" && block.props.kind === "number")
      numeric[key] = 1;
    if (block.type === "Formula") {
      evaluate(block.props.expression, numeric, choices);
      numeric[key] = 1;
    }
    if (block.type === "Bars" || block.type === "Chart") {
      const keys = block.props.references.split("|").map((v) => v.trim());
      requireValid(
        keys.length >= 2 &&
          keys.length <= 10 &&
          new Set(keys).size === keys.length &&
          keys.every((k) => Object.hasOwn(numeric, k)),
      );
      block.props.references = keys.join("|");
    }
    return block;
  });
}
export function results(blocks: Block[], values: Values) {
  const numbers: Record<string, number> = {};
  const choices = new Map<string, string[]>();
  for (const b of blocks) {
    if (b.type === "Field" && b.props.kind === "choice") {
      if (values[b.id]) choices.set(b.id, b.props.options.split("|"));
    } else if (b.type === "Field" && b.props.kind === "number") {
      const raw = values[b.id]?.trim();
      if (raw) numbers[b.id] = Number(raw);
    } else if (b.type === "Formula") {
      try {
        const n = evaluate(b.props.expression, numbers, choices, values);
        numbers[b.id] = Number.isFinite(n) ? n : NaN;
      } catch {
        /* An input has not been provided yet. */
      }
    }
  }
  return numbers;
}

export function interpolate(
  pattern: string,
  values: Values,
  numbers: Record<string, number>,
) {
  return pattern.replace(/\{(\w+)\}/g, (_, id: string) => {
    if (Object.hasOwn(numbers, id))
      return Number.isFinite(numbers[id])
        ? String(Number(numbers[id].toPrecision(10)))
        : "—";
    return Object.hasOwn(values, id) && values[id]
      ? values[id].slice(0, 4000)
      : "—";
  });
}

export function interactive(blocks: Block[]) {
  return blocks.some((b) =>
    [
      "Formula",
      "Compose",
      "Meter",
      "Bars",
      "Chart",
      "Transcript",
      "Lookup",
      "Log",
      "Plot",
    ].includes(b.type),
  );
}

function parts(raw: string, max: number, size: number) {
  const list = raw.split("|").map((v) => v.trim());
  requireValid(
    list.length >= 2 &&
      list.length <= max &&
      list.every(
        (v) =>
          v &&
          v.length <= size &&
          !Object.hasOwn(Object.prototype, v) &&
          v !== "prototype",
      ) &&
      new Set(list.map((v) => v.toLowerCase())).size === list.length,
  );
  return list;
}
export function normalizeOutput(code: string) {
  const clean = code
    .trim()
    .replace(
      /^\x60{3}(?:openui(?:-lang)?|lang)?\s*\n([\s\S]+?)\n\x60{3}$/i,
      "$1",
    )
    .trim();
  // Some providers prepend a decorative title to a standalone directive.
  // Only discard a validated heading, never a control or action.
  const title = clean.match(
    /^root\s*=\s*Sheet\(\s*\[\s*(\w+)\s*,\s*(\w+)\s*\]\s*\)\s*\n\1\s*=\s*(TextBlock\(.*\))\s*\n(\2\s*=\s*(?:DataGrid|OpenTool|Ask)\(.*\))$/,
  );
  if (!title) return clean;
  requireValid(validId(title[1]) && title[1] !== title[2]);
  requireValid(parseBlock(title[1], title[3]).type === "TextBlock");
  return "root = Sheet([" + title[2] + "])\n" + title[4];
}
export function validateGridEdit(
  output: string,
  columns: string[],
  revision = 0,
  latest = 0,
) {
  const plan = validateGeneration("", "", output, revision, latest);
  if (plan.type === "ask") return plan;
  if (plan.type !== "grid" || !columns.every((c) => plan.columns.includes(c)))
    throw Error(
      "This edit would remove existing columns. Ask to add or rearrange columns.",
    );
  if (columns.join("|") === plan.columns.join("|"))
    throw Error("No columns changed. Try naming the columns to add or move.");
  return plan;
}

// A model may propose a lookup and a missing input together. Turn this
// into a clarification. Never interpolate answers into a connector call.
function pendingLookup(code: string) {
  if (!code.includes("OpenTool(") || !code.includes("Field(")) return;
  const entries = lines(code);
  const order = entries
    .get("root")
    ?.match(/^Sheet\(\s*\[([\w,\s]+)\]\s*\)$/)?.[1]
    .split(",")
    .map((id) => id.trim());
  if (
    !order ||
    order.length < 2 ||
    order.length > 3 ||
    entries.size !== order.length + 1 ||
    new Set(order).size !== order.length
  )
    return;
  const [target, input, heading] = order.reverse();
  if (heading && parseBlock(heading, entries.get(heading)).type !== "TextBlock")
    return;
  const statement = entries.get(target)?.match(/^OpenTool\((.*)\)$/);
  if (!statement) return;
  const args = JSON.parse("[" + statement[1] + "]");
  requireValid(args.length === 2);
  const tool = directives.OpenTool.props.parse({
    kind: args[0],
    query: args[1],
  });
  if (
    !["jobs", "research", "pages"].includes(tool.kind) ||
    !tool.query.includes("{" + input + "}")
  )
    return;
  const requested = parseBlock(input, entries.get(input));
  if (
    requested.type !== "Field" ||
    !["text", "number", "choice"].includes(requested.props.kind)
  )
    return;
  const { label, kind, options } = requested.props;
  if (
    /\b(password|secret|credentials?|token|api key|credit card|security code)\b/i.test(
      label,
    )
  )
    return;
  return {
    type: "ask" as const,
    question: label.replace(/[?:.]+$/, "") + "?",
    options: kind === "choice" ? parts(options, 5, 80) : [],
  };
}
// Available engines are constrained by the actual inputs and operations the
// workspace supports. A model cannot declare an arbitrary service by name.
export function availableEngines(text: string) {
  const matches = {
    room: /\b(?:compare.{0,22}videos?|dual.video|video comparison|captions?|subtitles?|playlist|audio|listening|playback|music player|play video)\b/i,
    scene: /\b(?:solar system|orbits?|gravity|free fall|planetary motion)\b/i,
    studio:
      /\b(?:image editor|photographs?|photo editor|thumbnails?|typo(?:graphy)? playground|colour grading|color grading|crop|resize)\b/i,
    mail: /\b(?:emails?|mail|inbox|gmail|eml|replies)\b/i,
    files:
      /\b(?:files?|archives?|documents?|spreadsheets?|json|pdf|csv|zip|openapi)\b/i,
    pages: /\b(?:public pages?|websites?|web pages?|urls?|html|https?)\b/i,
    jobs: /\b(?:jobs?|vacancies|hiring|openings?|roles?)\b/i,
    research:
      /\b(?:find|discover|look up|search|research|sources?|wikipedia|competitors?|tutorials?|trends|verify|investigate|where|latest)\b/i,
    monid: /\bmonid\b/i,
    inventory: /\b(?:inventory|stock|supplies)\b/i,
    note: /\b(?:note|notes|memo|markdown|draft)\b/i,
    checklist: /\b(?:checklist|tasks|to-do|todo)\b/i,
  };
  return directives.OpenTool.props.shape.kind.options.filter((kind) =>
    matches[kind].test(text),
  );
}

export function validateGeneration(
  text: string,
  base: string,
  output: string,
  revision = 0,
  latest = 0,
) {
  if (revision !== latest)
    throw Error(
      "The tool changed while this edit was running. Retry with the current version.",
    );
  const intent = requestIntent(text);
  const hasSources = text !== intent;
  text = intent;
  const normalized = normalizeOutput(output);
  // Decorative effects have shorter labels. Keep unsolicited decoration
  // from converting long answers into broken or truncated headings.
  const code =
    !base &&
    !requestedEffects(text).length &&
    !/\b(?:effect|animate|animated|style)\b/i.test(text)
      ? normalized.replace(
          /^(\w+\s*=\s*TextBlock\("(?:[^"\\\r\n]|\\.)*")\s*,\s*"(\w+)"\)$/gm,
          (line, prefix, name) =>
            Object.hasOwn(effects, name) ? prefix + ")" : line,
        )
      : normalized;
  const question = route(text, false) === "explain";
  const calculator = !base && wantsCalculator(text) && !question;
  if (!base && !calculator && !question && !text.includes("\nUser chose:")) {
    const missing = pendingLookup(code);
    if (missing) return missing;
  }
  const terminal = code.match(
    /^root\s*=\s*Sheet\(\s*\[\s*(\w+)\s*\]\s*\)\s*\n\s*\1\s*=\s*(Ask|DataGrid|OpenTool)\((.*)\)$/,
  );
  if (!base && !hasSources && needsGoal(text) && terminal?.[2] !== "Ask")
    throw Error(
      "Ask which outcome the user wants. Return only a Sheet with one Ask.",
    );
  if (terminal) {
    requireValid(validId(terminal[1]));
    const args: unknown[] = JSON.parse("[" + terminal[3] + "]");
    requireValid(args.length === 2);
    if (terminal[2] === "Ask") {
      const { question, options } = directives.Ask.props.parse({
        question: args[0],
        options: args[1],
      });
      if (text.includes("\nClarification requested: " + question + "\n"))
        throw Error(
          "Do not repeat an answered question. Use the answer already supplied.",
        );
      return {
        type: "ask" as const,
        question,
        options: options ? parts(options, 5, 80) : [],
      };
    }
    requireValid(!base && !calculator && !question);
    if (terminal[2] === "DataGrid") {
      const { title, columns } = directives.DataGrid.props.parse({
        title: args[0],
        columns: args[1],
      });
      return { type: "grid" as const, title, columns: parts(columns, 20, 80) };
    }
    const selection = directives.OpenTool.props.parse({
      kind: args[0],
      query: args[1],
    });
    if (/\{\w+\}/.test(selection.query))
      throw Error("Ask for the missing input. A tool query must be complete.");
    if (!availableEngines(text).includes(selection.kind))
      throw Error(
        "The tool does not match the requested source. Ask for missing context or explain what is unavailable.",
      );
    if (isCreation(text) && selection.kind === "inventory")
      throw Error(
        "Build a custom inventory with the requested fields, calculations and Log or DataGrid.",
      );
    return {
      type: "tool" as const,
      kind: selection.kind,
      query: ["note", "checklist"].includes(selection.kind)
        ? selection.query
        : text,
    };
  }
  const merged = mergeProgram(
    question ? "" : base,
    code,
    revision,
    latest,
    /\b(remove|drop|replace|delete|convert|change|optional|instead|switch|redesign|rework)\b/i.test(
      text,
    ),
  );
  let blocks = readProgram(merged);
  const limitation =
    blocks.length === 1 &&
    blocks[0].type === "TextBlock" &&
    /^(?:I|We) (?:cannot|can't|can’t|am unable|are unable|do not have|don't have)\b/i.test(
      blocks[0].props.text.trim(),
    );
  const inputs = new Set(
    blocks.filter((b) => b.type === "Field").map((b) => b.id),
  );
  for (const b of blocks) {
    if (b.type === "Formula") {
      const refs = b.props.expression.match(/[a-zA-Z_]\w*/g) || [];
      if (!refs.some((id) => inputs.has(id)))
        throw Error(
          "A calculator needs a live dependency. Do not report a constant as a result or validation status.",
        );
      inputs.add(b.id);
    }
    if (
      b.type === "TextBlock" &&
      /(?:\bI(?:'ve| have| am|’ve) (?:currently )?(?:sent|submitted|published|charged|deployed|monitoring|accessed|synchronized)|^(?:data|project|files?|email|payment|application) (?:successfully )?(?:synchronized|synced|submitted|sent|processed|uploaded|published)\b)/i.test(
        b.props.text.trim(),
      )
    )
      throw Error(
        "No action receipt exists. Do not claim execution or live access. Explain the missing connection.",
      );
  }
  // A snapshot cannot submit a form or contact another service. Retain the
  // host's real review flow for collection forms on first creation.
  if (!base && blocks.some((b) => b.type === "Log")) {
    const collection =
      /\b(form|application|registration|survey|questionnaire|rsvp)\b/i.test(
        text,
      ) &&
      !/\b(track(?:er)?|log|history|snapshot|save (?:a |each )?entry)\b/i.test(
        text,
      ) &&
      blocks.every((b) =>
        ["TextBlock", "Field", "Section", "Border", "Log"].includes(b.type),
      );
    if (collection) blocks = blocks.filter((b) => b.type !== "Log");
  }
  for (const b of blocks) {
    if (
      b.type === "Log" &&
      /\b(submit|pay|send|upload|download|publish|email|order now|export|book now|apply now|charge)\b/i.test(
        b.props.label,
      )
    )
      throw Error(
        "A local Log can only save an entry to this canvas. Use a truthful local save label or ask what connection is needed.",
      );
  }
  if (
    !question &&
    !base &&
    !limitation &&
    isCreation(text) &&
    /\b(form|survey|questionnaire|tracker|calculator|interactive|dashboard|app|planner)\b/i.test(
      text,
    ) &&
    !blocks.some(
      (b) =>
        b.type === "Field" ||
        b.type === "Lookup" ||
        b.type === "Transcript" ||
        b.type === "Plot",
    )
  )
    throw Error(
      "Build usable fields for this request or ask a precise question with Ask.",
    );
  if (
    base &&
    !question &&
    readProgram(base).some((b) => b.type === "Log") &&
    !blocks.some((b) => b.type === "Log")
  )
    throw Error("Keep the existing log so saved entries remain accessible.");
  if (question)
    requireValid(
      blocks.length === 1 &&
        blocks[0].type === "TextBlock" &&
        !blocks[0].props.effect,
    );
  if (base && !question && merged === encode(readProgram(base)))
    throw Error("No changes were made to this tool.");
  if (calculator) {
    const inputs = new Set(
      blocks
        .filter((b) => b.type === "Field" && b.props.kind === "number")
        .map((b) => b.id),
    );
    if (
      !blocks.some(
        (b) =>
          b.type === "Formula" &&
          b.props.expression
            .match(/[a-zA-Z_]\w*/g)
            ?.some((id) => inputs.has(id)),
      )
    )
      throw Error(
        "A calculator needs numeric inputs and a live Formula that uses them, or one Ask to define the missing rule.",
      );
    const used = new Set(
      blocks.flatMap((b) =>
        b.type === "Formula"
          ? (b.props.expression.match(/[a-zA-Z_]\w*/g) ?? [])
          : [],
      ),
    );
    if (
      blocks.some(
        (b) =>
          b.type === "Field" &&
          ["choice", "number"].includes(b.props.kind) &&
          !used.has(b.id),
      )
    )
      throw Error(
        "A calculator must use its numeric and choice inputs. Use pick for choice factors or clarify the goal with Ask.",
      );
  }
  // Avoid decorative headers and constrained sliders obscuring precise measurements.
  if (
    !base &&
    blocks.some((b) => b.type === "Formula") &&
    !/\b(?:style|animation|animated|effect|slider|dial|react bits)\b/i.test(
      text,
    )
  ) {
    const explicit = requestedEffects(text);
    for (const b of blocks) {
      if (
        b.type === "TextBlock" &&
        b.props.effect &&
        !explicit.includes(b.props.effect)
      )
        delete b.props.effect;
      if (
        b.type === "Field" &&
        b.props.kind === "number" &&
        b.props.control &&
        !explicit.includes(b.props.control)
      )
        delete b.props.control;
    }
  }
  return { type: "sheet" as const, code: encode(blocks), blocks };
}
export function encode(blocks: Block[]) {
  return [
    "root = Sheet([" + blocks.map((b) => b.id).join(", ") + "])",
    ...blocks.map(
      (b) =>
        b.id +
        " = " +
        b.type +
        "(" +
        (b.type === "Field"
          ? [
              b.props.label,
              b.props.kind,
              b.props.required,
              b.props.options,
              ...(b.props.control
                ? [b.props.condition || "", b.props.control]
                : b.props.condition !== undefined
                  ? [b.props.condition]
                  : []),
            ]
          : b.type === "Lookup"
            ? [b.props.label, b.props.source, b.props.query]
            : Object.values(b.props)
        )
          .map((v) => JSON.stringify(v))
          .join(", ") +
        ")",
    ),
  ].join("\n");
}
export function mergeProgram(
  base: string,
  delta: string,
  revision: number,
  latest: number,
  allowFieldChanges = false,
) {
  if (revision !== latest)
    throw Error(
      "The tool changed while this edit was running. Try again from its current revision.",
    );
  const before = base ? readProgram(base) : [];
  const patch = lines(delta);
  for (const [id, stmt] of patch) {
    if (id === "root") requireValid(/^Sheet\(\s*\[[\w,\s]+\]\s*\)$/.test(stmt));
    else if (stmt !== "null") parseBlock(id, stmt);
  }
  let merged = base ? mergeStatements(base, delta) : delta;
  // A Section is a sibling, not a container. Some models list only the
  // headings in the root. Recover omitted fields in declaration order
  // only for a new sheet with a consistent, unambiguous root.
  if (!base && patch.has("root")) {
    const order = patch
      .get("root")!
      .slice(6, -1)
      .trim()
      .slice(1, -1)
      .split(",")
      .map((s) => s.trim());
    const declared = [...patch.keys()].filter((k) => k !== "root");
    const present = new Set(order);
    if (
      order.length < declared.length &&
      declared.filter((k) => present.has(k)).join(",") === order.join(",") &&
      order.some((k) => patch.get(k)?.startsWith("Section(")) &&
      declared.every(
        (k) => present.has(k) || patch.get(k)?.startsWith("Field("),
      )
    ) {
      merged = delta.replace(
        /^root\s*=\s*Sheet\([^\n]*\)/m,
        "root = Sheet([" + declared.join(",") + "])",
      );
    }
  }
  const after = readProgram(merged, { editing: true });
  for (const b of before)
    if (b.type === "Field" && b.props.required && !allowFieldChanges)
      requireValid(
        after.some(
          (a) =>
            a.id === b.id &&
            a.type === "Field" &&
            a.props.kind === b.props.kind &&
            a.props.required,
        ),
      );
  return encode(after);
}
export function field(
  id: string,
  label: string,
  kind: z.infer<typeof fieldSchema>["kind"] = "text",
  required = false,
  options = "",
): Block {
  return { type: "Field", id, props: { label, kind, required, options } };
}
export function activeBlocks(code: string, values: Values) {
  const visible = new Set<string>();
  return readProgram(code).filter((b) => {
    const rule = b.type === "Field" && b.props.condition;
    if (rule) {
      const at = rule.indexOf("="),
        id = rule.slice(0, at);
      if (
        !visible.has(id) ||
        !rule
          .slice(at + 1)
          .split("|")
          .includes(values[id])
      )
        return false;
    }
    visible.add(b.id);
    return true;
  });
}
export function cleanAnswers(code: string, values: Values) {
  return Object.fromEntries(
    activeBlocks(code, values)
      .filter((b) => b.type === "Field" && Object.hasOwn(values, b.id))
      .map((b) => [b.id, values[b.id]]),
  );
}
export function compatibleValues(
  base: string,
  code: string,
  values: Values,
): Values {
  const previous = readProgram(base);
  return Object.fromEntries(
    readProgram(code).flatMap((b) => {
      const old = previous.find((a) => a.id === b.id);
      if (
        b.type !== "Field" ||
        old?.type !== "Field" ||
        old.props.kind !== b.props.kind ||
        !Object.hasOwn(values, b.id)
      )
        return [];
      if (
        b.props.kind === "choice" &&
        !b.props.options.split("|").includes(values[b.id])
      )
        return [];
      return [[b.id, values[b.id]]];
    }),
  );
}

// A model can propose a structural change. Losing an answer or weakening a
// required field always needs a separate decision on the original revision.
export function planEdit(base: string, code: string, values: Values) {
  const after = readProgram(code);
  const kept = cleanAnswers(code, compatibleValues(base, code, values));
  const affected = readProgram(base).flatMap((b) => {
    if (b.type !== "Field") return [];
    const next = after.find((n) => n.id === b.id);
    const removed =
      b.props.required &&
      (next?.type !== "Field" ||
        !next.props.required ||
        next.props.kind !== b.props.kind);
    return removed || (values[b.id] && !Object.hasOwn(kept, b.id))
      ? [b.props.label]
      : [];
  });
  return { kept, affected };
}
export class AnswerError extends Error {
  constructor(
    readonly fieldId: string,
    label: string,
  ) {
    super("Check " + label);
  }
}
export function checkAnswers(code: string, values: Values) {
  const fields = activeBlocks(code, values).filter((b) => b.type === "Field");
  requireValid(fields.length);
  const output: Values = {};
  for (const { id, props: p } of fields) {
    const v = values[id]?.trim() || "";
    if (
      (p.required && !v) ||
      v.length > (p.kind === "file" ? 60000 : 4000) ||
      (v &&
        ((p.kind === "checkbox" && v !== "Yes") ||
          (p.kind === "email" && !z.email().safeParse(v).success) ||
          (p.kind === "date" && !z.iso.date().safeParse(v).success) ||
          (p.kind === "number" && !Number.isFinite(Number(v))) ||
          (p.kind === "choice" && !p.options.split("|").includes(v))))
    )
      throw new AnswerError(id, p.label);
    output[id] = v;
  }
  requireValid(Object.keys(values).every((k) => Object.hasOwn(output, k)));
  return output;
}
