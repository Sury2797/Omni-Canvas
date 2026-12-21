import assert from "node:assert/strict";
import { test } from "node:test";
import { lookupCommand, lookupPublic } from "../lib/lookup";
import { readProgram, encode, validateGeneration } from "../lib/program";
import { previewProgram } from "../lib/draft";
import { prompt } from "../lib/generator";
test("public lookup validates the provider before rendering a mixed sheet", () => {
  const code =
    'root = Sheet([a, b])\na = Lookup("Local conditions","weather","Paris")\nb = Lookup("Reading","links","Paris")';
  assert.deepEqual(readProgram(encode(readProgram(code))), readProgram(code));
  assert.match(previewProgram(code).schema, /Lookup/);
  assert.match(
    prompt("Build a weather dashboard for Paris", "")[0].content,
    /Lookup\(/,
  );
  assert.equal(
    validateGeneration("Build a weather dashboard for Paris", "", code, 0, 0)
      .type,
    "sheet",
  );
  assert.throws(() =>
    readProgram(code.replace("weather", "https://example.org")),
  );
  assert.throws(() => readProgram(code.replace("Paris", "x".repeat(121))));
});
test("lookup shortcuts keep multi-part requests and playback in their own routes", async () => {
  const props = lookupCommand("Find videos about space")!;
  assert.deepEqual(
    readProgram(encode([{ id: "lookup", type: "Lookup", props }]))[0].props,
    props,
  );
  assert.equal(
    lookupCommand("Find videos about ocean currents")?.query,
    "ocean currents",
  );
  assert.equal(lookupCommand("What's the weather in London?")?.query, "London");
  assert.equal(lookupCommand("/rates EUR")?.source, "rates");
  assert.equal(lookupCommand("play https://youtu.be/example"), undefined);
  assert.equal(lookupCommand("weather dashboard for Milan"), undefined);
  const [link] = await lookupPublic(
    "youtube",
    "cats & dogs",
    new AbortController().signal,
  );
  assert.equal(
    new URL(link.url).searchParams.get("search_query"),
    "cats & dogs",
  );
});
