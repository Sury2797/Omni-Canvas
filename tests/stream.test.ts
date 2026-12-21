import { test } from "node:test";
import assert from "node:assert/strict";
import { collect } from "../lib/stream";
import { prompt } from "../lib/generator";
import { formProgram } from "../lib/legacyForms";
test("cloud reader cleanup cannot replace completion or a provider error", async () => {
  const read = (terminal: string) => {
    const response = new Response("", { headers: { "X-Omni-Stream": "cloud" } });
    const decoded = new ReadableStream<string>({
      start(controller) {
        controller.enqueue('data: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: ' + terminal + '\n\n');
      },
      cancel() {
        throw new TypeError("connection already closed");
      },
    });
    Object.defineProperty(response.body, "pipeThrough", { value: () => decoded });
    return collect(response, new AbortController().signal, () => {});
  };
  assert.equal((await read("[DONE]")).code, "ok");
  await assert.rejects(read('{"error":"quota"}'), /rate limited/);
});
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
