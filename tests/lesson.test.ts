import test from "node:test";
import assert from "node:assert/strict";
import { chapters } from "../lib/lesson";
test("spoken chapters retain cue identity, split at long pauses and reject unavailable jumps", () => {
  const cues = [
    { start: 0, end: 2, text: "Welcome" },
    { start: 2, end: 4, text: "Pricing details" },
    { start: 19, end: 21, text: "New pricing" },
    { start: 24, end: 30, text: "Beyond" },
  ];
  assert.deepEqual(
    chapters(cues, 20).map((c) => [c.start, c.end, c.first]),
    [
      [0, 4, 0],
      [19, 20, 2],
    ],
  );
  assert.deepEqual(
    chapters(cues, 20, "PRICING").map((c) => c.start),
    [2, 19],
  );
  assert.deepEqual(chapters(cues, 20, "missing"), []);
  assert.deepEqual(chapters(cues, 0), []);
  assert.equal(cues[2].end, 21);
});
