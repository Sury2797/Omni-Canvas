import test from "node:test";
import assert from "node:assert/strict";
import {
  designProgram,
  encode,
  readProgram,
  requestedEffect,
} from "../lib/program";
import { previewFields } from "../lib/draft";
test("Choice styling survives removing its condition and editing field order", () => {
  for (const name of ["RubberSegment", "JellyRadio", "GlideSelect"] as const) {
    const blocks = readProgram(designProgram(name, "Priority"));
    const field = blocks[0];
    assert.ok(field.type === "Field");
    delete field.props.condition;
    assert.equal(encode(blocks), designProgram(name, "Priority"));
    assert.equal(field.props.kind, "choice");
  }
});
test("Treatment names match complete words only", () => {
  assert.equal(requestedEffect("Use react bits spring check"), "SpringCheck");
  assert.equal(requestedEffect("Show an orbital path"), undefined);
  assert.equal(requestedEffect("Show a folder for beginners"), undefined);
});
test("Provisional UI never mounts two background treatments", () => {
  const code = previewFields(
    'a = TextBlock("Title","ShinyText")\nb = TextBlock("Extra","Strands")\nc = Field("Name","text",false,"")\n',
  );
  assert.deepEqual(
    readProgram(code).map((x) => x.id),
    ["a", "c"],
  );
});
