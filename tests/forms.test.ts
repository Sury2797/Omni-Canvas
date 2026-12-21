import {formProgram} from "../lib/legacyForms";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  activeBlocks,
  AnswerError,
  cleanAnswers,
  readProgram,
  mergeProgram,
  checkAnswers,
} from "../lib/program";
import { DatabaseSync } from "node:sqlite";
import { Forms } from "../lib/forms";
test("visibility rules remove hidden answers from drafts and reject stale submissions", () => {
  const code = formProgram("survey");
  const current = { rating: "Poor", comment: "Slow" };
  assert.equal(activeBlocks(code, current).length, 2);
  const hidden = { ...current, rating: "Excellent" };
  assert.deepEqual(cleanAnswers(code, hidden), { rating: "Excellent" });
  assert.throws(() => checkAnswers(code, hidden));
  assert.throws(() => readProgram(code.replace("rating=Fair", "missing=Fair")));
  assert.throws(() =>
    readProgram(code.replace("rating=Fair", "rating=Invalid")),
  );
});
const base =
  'root = Sheet([name, age])\nname = Field("Name", "text", true, "")\nage = Field("Age", "number", false, "")';
test("validation identifies the failing field even when labels match", () => {
  const code = base.replace('"Age", "number", false', '"Name", "text", true');
  assert.throws(
    () => checkAnswers(code, { name: "Avery" }),
    (e: unknown) => e instanceof AnswerError && e.fieldId === "age" && e.message === "Check Name",
  );
});
test("named patches preserve fields and reject incomplete, unsafe or stale drafts", () => {
  const changed = mergeProgram(
    base,
    'age = Field("Years", "number", false, "")',
    3,
    3,
  );
  assert.equal(readProgram(changed)[0].id, "name");
  assert.match(changed, /Years/);
  for (const patch of [
    "root = Sheet([age])",
    'age = Script("abc")',
    'age = Field("Age",',
    'age = Field("Age", "number", false, "")\nage = Bad()',
    'age = Query("run",{})',
    'age = Field("Age", "number", false, "")',
  ])
    assert.throws(() =>
      mergeProgram(base, patch, 3, patch.endsWith('"")') ? 4 : 3),
    );
  assert.throws(() => checkAnswers(base, { age: "3" }));
  assert.throws(() => checkAnswers(base, { name: "Sam", private: "oops" }));
  assert.ok(
    readProgram(formProgram("Customer satisfaction survey")).length > 1,
  );
});
test("limited links, stored receipts, duplicate and revocation policy", () => {
  const db = new DatabaseSync(":memory:"),
    forms = new Forms(db);
  const owner = crypto.randomUUID(),
    id = crypto.randomUUID(),
    nonce = crypto.randomUUID();
  const share = forms.release(owner, id, base, 1);
  assert.throws(() => forms.list(crypto.randomUUID(), id));
  const r = forms.submit(share.token, nonce, { name: "Jo" });
  assert.equal(forms.submit(share.token, nonce, { name: "Jo" }).id, r.id);
  assert.equal(
    forms.submit(share.token, crypto.randomUUID(), { name: "Ki" }).status,
    "Waitlisted",
  );
  assert.equal(forms.list(owner, id).length, 2);
  assert.throws(() => forms.revoke(crypto.randomUUID(), id));
  forms.revoke(owner, id);
  assert.throws(() =>
    forms.submit(share.token, crypto.randomUUID(), { name: "Kim" }),
  );
  assert.equal(forms.list(owner, id).length, 2);
  db.close();
});
