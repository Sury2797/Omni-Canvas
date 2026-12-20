import test from "node:test";
import assert from "node:assert/strict";
import { duplicateTab, projectExport, restoreViews } from "../lib/copy";
import { empty, active } from "../lib/workspace";
test("copies and recovery isolate guest capabilities and retain live grants across layout undo", () => {
  const p = empty(),
    t = active(p);
  t.items = [
    {
      id: "a",
      kind: "form",
      data: { token: "expired", values: { name: "draft" } },
      rev: 1,
      title: "Form",
      x: 0,
      y: 0,
      w: 300,
      h: 400,
    },
  ];
  const copy = duplicateTab(t);
  assert.notEqual(t.items[0].id, copy.items[0].id);
  assert.equal(copy.items[0].data.token, undefined);
  assert.doesNotMatch(projectExport(p), /expired/);
  const current = structuredClone(p);
  active(current).items[0].data = { token: "current" };
  const restored = active(restoreViews(current, p)).items[0].data;
  assert.equal(restored.token, "current");
  assert.deepEqual(restored.values, { name: "draft" });
  assert.throws(() => restoreViews(empty(), p));
});
