// Explicit, opt-in inference tests. Never run a returned directive or connector.
import { readFileSync, appendFileSync, existsSync, mkdirSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { tsImport } from "tsx/esm/api";
import assert from "node:assert/strict";

assert.equal(process.env.OMNI_LIVE_FREE, "1");
const load = (file) => tsImport("../lib/" + file + ".ts", import.meta.url);
const { providers, routeStream } = await load("cloudRouter");
const { prompt } = await load("generator");
const { validateGeneration } = await load("program");
const { collect } = await load("stream");
const routes = providers().filter((p) => p.name !== "Nebius");
assert.ok(routes.length);
const cases = JSON.parse(readFileSync("../qa/scenarios.json", "utf8"));
assert.equal(new Set(cases.map((c) => c.id)).size, 250);
const path = "../qa/generative/catalogue.jsonl";
mkdirSync("../qa/generative", { recursive: true });
const prior = new Map();
if (existsSync(path)) {
  for (const line of readFileSync(path, "utf8")
    .trim()
    .split("\n")
    .filter(Boolean)) {
    const record = JSON.parse(line);
    prior.set(record.id, record);
  }
}
let stalled = 0;
const work = cases.filter(
  (c) =>
    !process.env.OMNI_CASES || process.env.OMNI_CASES.split(",").includes(c.id),
);
for (const { id, prompt: text } of work) {
  const previous = prior.get(id);
  if (
    !process.env.OMNI_CASES &&
    previous?.text === text &&
    (previous.type || !process.argv.includes("--retry"))
  )
    continue;
  const start = Date.now();
  const signal = AbortSignal.timeout(125000);
  const entry = {
    id,
    text,
    time: new Date(start).toISOString(),
    routes: [],
    chunks: 0,
  };
  try {
    const response = routeStream(
      routes,
      prompt(text, ""),
      signal,
      fetch,
      (code) => {
        try {
          validateGeneration(text, "", code);
        } catch (error) {
          entry.rejection = {
            reason: error.message.slice(0, 200),
            layout: code.slice(0, 2000),
          };
          throw error;
        }
      },
    );
    const result = await collect(
      response,
      signal,
      () => {
        if (!entry.chunks++) entry.firstMs = Date.now() - start;
      },
      (name, repair) => entry.routes.push({ name, repair }),
    );
    const parsed = validateGeneration(text, "", result.code);
    entry.type = parsed.type;
    entry.code = result.code;
    entry.usage = result.usage;
    entry.provider = result.provider;
  } catch (error) {
    entry.error = error.message.slice(0, 180);
  }
  entry.ms = Date.now() - start;
  stalled = entry.routes.length ? 0 : stalled + 1;
  if (!entry.routes.length && stalled <= 2) {
    await wait(62000);
    work.push({ id, prompt: text });
    continue;
  }
  if (!entry.routes.length) {
    console.log("No provider available. Resume later.");
    break;
  }
  appendFileSync(path, JSON.stringify(entry) + "\n");
  console.log(id, entry.provider, entry.type || entry.error, entry.ms);
  await wait(Math.max(300, 2500 - entry.ms));
}
