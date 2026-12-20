import test from "node:test";
import assert from "node:assert/strict";
import { previewFields } from "../lib/draft";
test("stream preview includes only validated, non-executable complete fields once", () => {
  const f = 'title = Field("Job","text",true,"")\n';
  const result = previewFields(
    "root = Sheet([title,age])\n" +
      f +
      f +
      'bad = Mutation("write",{})\nage = Field("Age",',
  );
  assert.equal(
    result,
    'root = Sheet([title])\ntitle = Field("Job", "text", true, "")',
  );
  assert.equal(previewFields('x = Field("Job", Query("url"),true,"")\n'), "");
});
