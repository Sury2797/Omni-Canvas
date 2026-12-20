import test from "node:test";
import assert from "node:assert/strict";
import { calculate, route } from "../lib/local";
test("ordinary arithmetic and bounded syntax", () => {
  for (const [input, result] of [
    ["2 + 0", 2],
    ["what is 11 minus 3?", 8],
    ["(12 - 4) × 2 + 3", 19],
    ["-0.1 - 0.2", -0.3],
    ["divide 21 by 3", 7],
    ["add 6 and 7", 13],
  ] as const)
    assert.equal(calculate(input)?.value, result, input);
  for (const input of [
    "alert(3)",
    "9/0",
    "1 +",
    "2 + 3; document.cookie",
    "9 ** 9",
    "2 + (4",
    "7 1",
  ])
    assert.equal(calculate(input), null, input);
});
test("interpret follow-ups without creating unrelated work", () => {
  for (const cmd of [
    "Let me change them",
    "Make those numbers editable",
    "turn that answer into a calculator I can reuse",
  ])
    assert.equal(route(cmd, true), "calculator");
  assert.equal(route("what is this?", false), "explain");
  assert.equal(route("please buy this", false), "restricted");
  assert.equal(route("create a volunteer signup form", false), "form");
});
