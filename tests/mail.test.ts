import test from "node:test";
import assert from "node:assert/strict";
import { readMail, draft } from "../lib/mail";
test("draft reopens offline with Unicode text and no injected recipients", async () => {
  const raw = draft(
    "me@example.com",
    "Réunion and ☕",
    "Please confirm the interview?",
  );
  const m = await readMail(new TextEncoder().encode(raw).buffer, "draft.eml");
  assert.equal(m.subject, "Réunion and ☕");
  assert.equal(m.text, "Please confirm the interview?");
  assert.ok(m.categories.includes("Interview"));
  assert.throws(() =>
    draft("me@example.com", "New\r\nBcc: you@example.com", "Message"),
  );
});
