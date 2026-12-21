import assert from "node:assert/strict";
import { test } from "node:test";
import { personalRoute, routeStream } from "../lib/cloudRouter";
import { personalSchema, personalProviders } from "../lib/personal";
import { readProgram, encode } from "../lib/program";
import { previewProgram } from "../lib/draft";
import { prompt } from "../lib/generator";

test("charts and borders round-trip and only reference known numeric controls", () => {
  const code =
    'root = Sheet([a, b, c, d])\na = Field("A","number",true,"")\nb = Formula("B","a * 2")\nc = Border("Totals","double")\nd = Chart("Results","a|b","columns")';
  for (const kind of ["line", "columns", "donut"]) {
    const source = code.replace("columns", kind);
    const blocks = readProgram(source);
    assert.deepEqual(readProgram(encode(blocks)), blocks);
    assert.match(previewProgram(source).schema, /Chart/);
  }
  for (const bad of ["a|c", "a|z", "a|a", "a|__proto__"])
    assert.throws(() => readProgram(code.replace("a|b", bad)));
  assert.throws(() => readProgram(code.replace("double", "url(bad)")));
  assert.throws(() => readProgram(code.replace("columns", "html")));
  const system = prompt("Build a chart with a dotted border", "")[0].content;
  assert.match(system, /Chart\(/);
  assert.match(system, /Border\(/);
});
test("personal provider routes are isolated, pinned and never repaired automatically", async () => {
  const key = "fixture-not-a-credential";
  const hosts = [
    "generativelanguage.googleapis.com",
    "api.groq.com",
    "openrouter.ai",
    "api.tokenfactory.nebius.com",
  ];
  for (const [i, provider] of personalProviders.entries()) {
    const entry = personalSchema.parse({
      provider,
      key,
      model: provider === "OpenRouter" ? "openrouter/free" : "test-model",
    });
    const route = personalRoute(entry);
    assert.equal(new URL(route.url).hostname, hosts[i]);
    assert.equal(route.key, key);
    let calls = 0;
    const res = routeStream(
      [route],
      [],
      new AbortController().signal,
      async (url, options) => {
        calls++;
        assert.equal(url, route.url);
        assert.equal(
          new Headers(options?.headers).get("authorization"),
          "Bearer " + key,
        );
        assert.equal(options?.redirect, "error");
        assert.ok(!String(options?.body).includes(key));
        return new Response(
          'data: {"choices":[{"delta":{"content":"bad"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
        );
      },
      () => {
        throw Error("invalid");
      },
    );
    const stream = await res.text();
    assert.match(stream, /invalid/);
    assert.ok(!stream.includes(key));
    assert.equal(calls, 1);
  }
  assert.throws(() =>
    personalRoute({ key, model: "vendor/paid", provider: "OpenRouter" }),
  );
  assert.throws(() =>
    personalSchema.parse({
      provider: "Gemini",
      key,
      model: "x",
      url: "https://example.org",
    }),
  );
});
