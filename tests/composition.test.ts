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
