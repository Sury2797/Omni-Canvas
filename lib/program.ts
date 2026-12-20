import { z } from "zod";
import { mergeStatements } from "@openuidev/lang-core";

import { effects, type Effect } from "./effects";
import { evaluate, wantsCalculator, route } from "./local";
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
export const components = {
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
      "Open a real workspace tool for a specific request. Pass only the user's intended query, or actual content for a note/checklist. Does not authorize execution.",
  },
};
export type Block = { id: string } & (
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
  const m = statement?.match(/^(Field|TextBlock|Formula|Bars)\((.*)\)$/);
  requireValid(m);
  const args: unknown[] = JSON.parse("[" + m[2] + "]");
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
export function readProgram(code: string) {
  const entries = lines(code);
  const root = entries.get("root")?.match(/^Sheet\(\s*\[([\w,\s]+)\]\s*\)$/);
  requireValid(root);
  const keys = root[1].split(",").map((k) => k.trim());
  requireValid(
    new Set(keys).size === keys.length && entries.size === keys.length + 1,
  );
  const numeric: Record<string, number> = {},
    choices = new Map<string, string[]>();
  let decorated = false;
  return keys.map((key) => {
    requireValid(validId(key));
    const block = parseBlock(key, entries.get(key));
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
    if (block.type === "Bars") {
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
  return code
    .trim()
    .replace(
      /^\x60{3}(?:openui(?:-lang)?|lang)?\s*\n([\s\S]+?)\n\x60{3}$/i,
      "$1",
    )
    .trim();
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
  const code = normalizeOutput(output);
  const calculator =
    !base && wantsCalculator(text) && route(text, false) !== "explain";
  const terminal = code.match(
    /^root\s*=\s*Sheet\(\s*\[\s*(\w+)\s*\]\s*\)\s*\n\s*\1\s*=\s*(Ask|DataGrid|OpenTool)\((.*)\)$/,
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
      return {
        type: "ask" as const,
        question,
        options: options ? parts(options, 5, 80) : [],
      };
    }
    requireValid(!base && !calculator);
    if (terminal[2] === "DataGrid") {
      const { title, columns } = directives.DataGrid.props.parse({
        title: args[0],
        columns: args[1],
      });
      return { type: "grid" as const, title, columns: parts(columns, 20, 80) };
    }
    return {
      type: "tool" as const,
      ...directives.OpenTool.props.parse({ kind: args[0], query: args[1] }),
    };
  }
  const question = base && route(text, false) === "explain";
  const merged = mergeProgram(question ? "" : base, code, revision, latest);
  const blocks = readProgram(merged);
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
  const merged = base ? mergeStatements(base, delta) : delta;
  const after = readProgram(merged);
  for (const b of before)
    if (b.type === "Field" && b.props.required)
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
export function formProgram(text: string) {
  const list: Block[] = [];
  if (/workshop/i.test(text)) {
    list.push(
      field("name", "Full name", "text", true),
      field("email", "Email", "email", true),
      field("attendance", "Applying as", "choice", true, "Individual|Team"),
      conditional("team", "Team name", "text", "attendance=Team"),
      conditional("members", "Other members", "long", "attendance=Team"),
      field("project", "What will you build?", "long", true),
      field("access", "Access needs"),
      field(
        "consent",
        "I agree to share this application for review",
        "checkbox",
        true,
      ),
    );
  } else if (/college|admission|university/i.test(text)) {
    list.push(
      field("name", "Full name", "text", true),
      field("email", "Email", "email", true),
      field("phone", "Phone"),
      field("program", "Program", "choice", true, "Undergraduate|Postgraduate"),
      field("subject", "Subject area", "text", true),
      field("start", "Start date", "date"),
      field("school", "School transcript (.txt or .md)", "file", true),
      conditional(
        "degree",
        "Degree transcript (.txt or .md)",
        "file",
        "program=Postgraduate",
      ),
      field("agreement", "Information is accurate", "checkbox", true),
    );
  } else if (/survey|satisfaction|feedback/i.test(text)) {
    list.push(
      field(
        "rating",
        "How would you rate your experience?",
        "choice",
        true,
        "Excellent|Good|Fair|Poor",
      ),
      conditional(
        "comment",
        "What could we improve?",
        "long",
        "rating=Fair|Poor",
      ),
    );
  } else {
    list.push(
      field("name", "Full name", "text", true),
      field("email", "Email", "email", true),
    );
    if (/job|application|hiring|career/i.test(text))
      list.push(
        field("role", "Role", "text", true),
        field("cv", "CV (.txt or .md)", "file", true),
        field(
          "consent",
          "I agree to share my application for review",
          "checkbox",
          true,
        ),
      );
    else if (/rsvp|event|registration|signup/i.test(text))
      list.push(
        field("attendance", "Attendance", "choice", true, "In person|Online"),
        field("access", "Access needs", "long"),
      );
    else list.push(field("message", "Message", "long"));
  }
  return encode(list);
}
function conditional(
  id: string,
  label: string,
  kind: "file" | "long" | "text",
  condition: string,
): Block {
  return {
    id,
    type: "Field",
    props: {
      label,
      kind,
      required: kind === "file" || id === "team",
      options: "",
      condition,
    },
  };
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
