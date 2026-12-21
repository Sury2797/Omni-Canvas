import test from "node:test";
import assert from "node:assert/strict";
import { shouldGenerate, refersToSelection, route } from "../lib/local";
import {
  planEdit,
  field,
  encode,
  readProgram,
  validateGeneration,
  interpolate,
  results,
} from "../lib/program";
import { previewProgram } from "../lib/draft";
test("generated text cannot stand in for a receipt or a computed validation result", () => {
  assert.throws(() =>
    validateGeneration(
      "Check a schema",
      "",
      'root = Sheet([x,y])\nx = Field("Schema","text",true,"")\ny = Formula("Valid","1")',
    ),
  );
  assert.throws(() =>
    validateGeneration(
      "Resume a project",
      "",
      'root = Sheet([x])\nx = TextBlock("Data synchronized from external device.")',
    ),
  );
  const reply = validateGeneration(
    "Build an interactive prototype",
    "",
    'root = Sheet([x])\nx = TextBlock("I cannot run this workflow with the current connections.", "TechText")',
  );
  assert.ok(reply.type === "sheet" && !reply.code.includes("TechText"));
});
test("an explicit destructive change requires review and keeps compatible values", () => {
  const base = encode([
    field("part", "Part", "text", true),
    field("code", "Code", "text", true),
  ]);
  const delta = "root = Sheet([part])\ncode = null";
  assert.throws(() => validateGeneration("Add a title", base, delta));
  const next = validateGeneration("Remove the code field", base, delta);
  assert.ok(next.type === "sheet");
  assert.deepEqual(planEdit(base, next.code, { part: "rim", code: "01" }), {
    affected: ["Code"],
    kept: { part: "rim" },
  });
});

const tool = [
  "root = Sheet([group, count, cost, total, goal, summary, log])",
  'group = Section("Batch details","columns")',
  'count = Field("Copies","number",true,"")',
  'cost = Field("Cost per copy","number",true,"")',
  'total = Formula("Total","count * cost")',
  'goal = Meter("Budget used","total","300")',
  'summary = Compose("Estimate","{count} copies cost {total}.")',
  'log = Log("Save estimate","count|cost|total")',
].join("\n");

test("new flat sheets recover omitted section fields without accepting hidden actions", () => {
  const partial = tool.replace("group, count, cost, total", "group, total");
  const result = validateGeneration("make a quote tracker", "", partial);
  assert.ok(result.type === "sheet");
  assert.equal(result.blocks.length, 7);
  assert.throws(() =>
    validateGeneration(
      "make a quote tracker",
      "",
      partial.replace("summary, log", "summary"),
    ),
  );
});

test("a model cannot present a private snapshot as an external submission", () => {
  const code =
    'root = Sheet([name,save])\nname = Field("Name","text",true,"")\nsave = Log("Submit registration","name")';
  const draft = validateGeneration(
    "Create an event registration form",
    "",
    code,
  );
  assert.ok(draft.type === "sheet");
  assert.equal(draft.blocks.length, 1);
  assert.doesNotMatch(draft.code, /Log/);
  assert.throws(
    () => validateGeneration("Build a registration tracker", "", code),
    /local Log/,
  );
});

test("missing source and missing selection require a question", () => {
  for (const text of [
    "Turn this document into a form",
    "Rename field three",
    "Use this spreadsheet",
  ]) {
    assert.throws(
      () => validateGeneration(text, "", tool),
      /Ask which outcome/,
    );
  }
});

test("a title cannot conceal multiple actions or route websites to video playback", () => {
  const code =
    'root = Sheet([title,r])\ntitle = TextBlock("Compare")\nr = OpenTool("room", "dual-video comparison")';
  assert.equal(
    validateGeneration("Build a dual-video comparison player", "", code).type,
    "tool",
  );
  assert.throws(() => validateGeneration("Compare five websites", "", code));
  assert.throws(() =>
    validateGeneration(
      "Compare videos",
      "",
      code.replace('TextBlock("Compare")', 'OpenTool("files","compare")'),
    ),
  );
  assert.throws(() =>
    validateGeneration(
      "Compare videos",
      "",
      code.replace("dual-video", "{source}"),
    ),
  );
});
test("unsupported engines cannot invent functionality or override the user's query", () => {
  const tool =
    'root = Sheet([t])\nt = OpenTool("scene","render a custom world")';
  assert.throws(() =>
    validateGeneration("Create an ocean simulation", "", tool),
  );
  const result = validateGeneration(
    "Find remote jobs",
    "",
    tool.replace('"scene"', '"jobs"'),
  );
  assert.ok(result.type === "tool");
  assert.equal(result.query, "Find remote jobs");
});
test("an incomplete research request asks for the missing value without invoking a tool", () => {
  const code =
    'root = Sheet([device,lookup])\ndevice = Field("Laptop model","text",true,"")\nlookup = OpenTool("research","parts for {device}")';
  assert.deepEqual(validateGeneration("Find compatible parts", "", code), {
    type: "ask",
    question: "Laptop model?",
    options: [],
  });
  assert.throws(() =>
    validateGeneration(
      "Find compatible parts",
      "",
      code.replace("Laptop model", "API key"),
    ),
  );
});

test("creation requests always reach generation, including former shortcut names", () => {
  for (const text of [
    "make a form",
    "Create a table",
    "build a calculator",
    "a checklist",
    "/jobs",
    "/research",
    "make a note",
    "create a listening room",
    "design an inventory",
    "create a simulation",
    "make a thumbnail studio",
    "build an app with a send button",
    "create a pin design",
    "make a reminder to keep this appointment",
  ]) {
    assert.equal(shouldGenerate(text, route(text, false)), true, text);
  }
  assert.equal(refersToSelection("also show the weekly average"), true);
  assert.equal(refersToSelection("can you add a new column?"), true);
  assert.equal(
    refersToSelection("make a new interface for this other project"),
    false,
  );
  assert.equal(refersToSelection("create a running calculator"), false);
  assert.equal(route("pin this answer", false), "pin");
  assert.equal(
    shouldGenerate(
      "Export subtitles as VTT",
      route("Export subtitles as VTT", false),
    ),
    false,
  );
  assert.equal(
    shouldGenerate("Compare my files", route("Compare my files", false)),
    false,
  );
});
test("generated controls interoperate, and unbound or unsafe outputs fail validation", () => {
  const blocks = readProgram(tool);
  const values = { count: "7", cost: "2" };
  assert.equal(
    interpolate(
      "{count} copies cost {total}.",
      values,
      results(blocks, values),
    ),
    "7 copies cost 14.",
  );
  for (const bad of ['"total","0"', '"total","unknown"', '"unknown","100"'])
    assert.throws(() => readProgram(tool.replace('"total","300"', bad)));
  assert.throws(() => readProgram(tool.replace("{total}", "{missing}")));
  assert.throws(() =>
    readProgram(tool.replace("count|cost|total", "cost|group")),
  );
  assert.throws(() =>
    validateGeneration(
      "create a form",
      "",
      'root = Sheet([a])\na = TextBlock("All done")',
    ),
  );
  assert.throws(() =>
    validateGeneration(
      "build a pottery tracker",
      "",
      'root = Sheet([x])\nx = OpenTool("inventory","pottery")',
    ),
  );
});
test("partial edits resolve existing dependencies and show only declared blocks", () => {
  const patch = 'total = Formula("Combined cost","count * cost * 2")';
  const edit = previewProgram(patch, tool);
  assert.equal(readProgram(edit.schema).length, 7);
  assert.equal(edit.ready, 1);
  assert.equal(
    results(readProgram(edit.schema), { count: "2", cost: "3" }).total,
    12,
  );
  assert.doesNotMatch(
    previewProgram(tool + '\nstray = TextBlock("unlinked")').schema,
    /unlinked/,
  );
  assert.equal(
    previewProgram(tool.split("\n").slice(0, 4).join("\n")).ready,
    3,
  );
  assert.doesNotMatch(
    previewProgram(tool.replace("count * cost", "bad()")).schema,
    /bad\(\)/,
  );
});
