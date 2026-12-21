import { test } from "node:test";
import assert from "node:assert/strict";
import { providers, routeStream } from "../lib/cloudRouter";
import { collect } from "../lib/stream";
const routes = providers({
  GEMINI_FREE_ONLY: "yes",
  GEMINI_API_KEY: "a",
  GROQ_FREE_ONLY: "yes",
  GROQ_API_KEY: "b",
  OPENROUTER_API_KEY: "c",
});
const messages = [
  { role: "system", content: "schema" },
  { role: "assistant", content: "current" },
  { role: "user", content: "edit" },
];
const event = (text: string, end = false) =>
  "data: " +
  JSON.stringify({
    choices: [{ delta: { content: text }, finish_reason: end ? "stop" : null }],
  }) +
  "\n\n" +
  (end ? "data: [DONE]\n\n" : "");
test("paid routes stay disabled by default", () => {
  assert.deepEqual(
    providers({
      GEMINI_API_KEY: "x",
      NEBIUS_API_KEY: "x",
      NEBIUS_MODEL: "m",
      GROQ_API_KEY: "x",
      OPENROUTER_MODEL: "paid",
      OPENROUTER_API_KEY: "x",
    }),
    [],
  );
});
test("429 then interrupted stream restarts with the whole original context and partial draft", async () => {
  const calls: unknown[][] = [],
    names: string[] = [],
    partials: string[] = [];
  const signal = new AbortController().signal;
  const stream = routeStream(routes, messages, signal, async (_, options) => {
    calls.push(JSON.parse(String(options?.body)).messages);
    return calls.length === 1
      ? new Response(null, { status: 429 })
      : new Response(
          calls.length === 2
            ? event("root =")
            : event("root = Sheet([])", true),
        );
  });
  const result = await collect(
    stream,
    signal,
    (x) => partials.push(x),
    (x) => names.push(x),
  );
  assert.deepEqual(names, ["Gemini", "Groq", "OpenRouter"]);
  assert.deepEqual(calls[2].slice(0, 3), messages);
  assert.deepEqual(calls[2][3], { role: "assistant", content: "root =" });
  assert.deepEqual(partials, ["root =", "root = Sheet([])"]);
  assert.equal(result.code, "root = Sheet([])");
});
test("abort never replays to next provider", async () => {
  let count = 0;
  const c = new AbortController();
  const stream = routeStream(routes.slice(1), messages, c.signal, async () => {
    count++;
    c.abort();
    throw Error();
  });
  await assert.rejects(collect(stream, c.signal, () => {}));
  assert.equal(count, 1);
});
test("incomplete final stream cannot commit", async () => {
  const signal = new AbortController().signal;
  await assert.rejects(
    collect(
      routeStream(
        routes.slice(-1),
        messages,
        signal,
        async () => new Response(event("unfinished")),
      ),
      signal,
      () => {},
    ),
  );
});

test("loopback discovery accepts normalized URL but rejects cross-origin and external Host", async () => {
  const { authorize, hosted } = await import("../lib/access");
  if (hosted) return;
  const check = (host: string, origin?: string) =>
    authorize(
      new Request("http://localhost:3211/api/generate", {
        method: origin ? "POST" : "GET",
        headers: origin ? { host, origin } : { host },
      }),
    );
  assert.equal(await check("127.0.0.1:3211"), true);
  assert.equal(await check("127.0.0.1:3211", "http://127.0.0.1:3211"), true);
  assert.equal(await check("127.0.0.1:3211", "https://example.org"), false);
  assert.equal(await check("example.org"), false);
});

test("silent automatic provider yields to a free fallback after 15 seconds", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const signal = new AbortController().signal;
  let calls = 0;
  const stream = routeStream(
    routes.slice(1),
    messages,
    signal,
    async (_, init) => {
      if (++calls === 1)
        return new Promise<Response>((_, reject) =>
          init?.signal?.addEventListener("abort", () =>
            reject(Error("silent")),
          ),
        );
      return new Response(event("complete", true));
    },
  );
  t.mock.timers.tick(14999);
  assert.equal(calls, 1);
  t.mock.timers.tick(1);
  const result = await collect(stream, signal, () => {});
  assert.equal(calls, 2);
  assert.equal(result.code, "complete");
});
