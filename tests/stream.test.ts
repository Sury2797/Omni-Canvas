import { test } from "node:test";
import assert from "node:assert/strict";
import { collect } from "../lib/stream";
import { prompt } from "../lib/generator";
import { formProgram } from "../lib/legacyForms";
test("use a backend edit prompt with the prior tool", () => {
  const prev = formProgram("survey"),
    messages = prompt("add a name field", prev);
  assert.ok(messages[0].content.includes("Field"));
  assert.ok(messages[0].content.length > 500);
  assert.equal(messages[2].content, prev);
});
test("headless adapter accepts split output only on completion", async () => {
  const chunks = ["root = ", "Sheet([a])"]
    .map(
      (content) =>
        "data: " +
        JSON.stringify({ choices: [{ delta: { content } }] }) +
        "\n\n",
    )
    .join("");
  const signal = new AbortController().signal;
  const response = new Response(chunks + "data: [DONE]\n\n");
  assert.equal(
    (await collect(response, signal, () => {})).code,
    "root = Sheet([a])",
  );
  await assert.rejects(collect(new Response(chunks), signal, () => {}));
  await assert.rejects(
    collect(new Response(chunks), AbortSignal.abort(), () => {}),
  );
});
