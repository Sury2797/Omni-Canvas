// Model contract tests, not an action runner. Never send expected outcomes.
import { readFileSync, appendFileSync, existsSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { tsImport } from "tsx/esm/api";
import assert from "node:assert/strict";
assert.equal(process.env.OMNI_LIVE_FREE, "1");
const load = (file) => tsImport("../lib/" + file + ".ts", import.meta.url);
const { providers, routeStream } = await load("cloudRouter");
const { prompt } = await load("generator");
const { validateGeneration } = await load("program");
const { collect } = await load("stream");
const { needsGoal } = await load("local");
const routes = providers().filter((p) => p.name !== "Nebius");
assert.ok(routes.length);
const cases = JSON.parse(readFileSync("../qa/scenarios.json", "utf8"));
const path = "../qa/generative/catalogue.jsonl";
const done = new Set();
if (existsSync(path))
  for (const line of readFileSync(path, "utf8")
    .trim()
    .split("\n")
    .filter(Boolean)) {
    const row = JSON.parse(line);
    if (row.code) {
      try {
        validateGeneration(row.text, "", row.code);
        done.add(row.id);
      } catch {
        done.delete(row.id);
      }
    }
  }
const groups = new Map();
for (const { id, prompt: text } of cases) {
  if (
    process.env.OMNI_CASES
      ? !process.env.OMNI_CASES.split(",").includes(id)
      : done.has(id)
  )
    continue;
  const system = prompt(text, "")[0].content;
  if (!groups.has(system)) groups.set(system, []);
  groups.get(system).push({ id, text });
}
const work = [];
for (const [system, rows] of groups) {
  const size = needsGoal(rows[0].text) ? 14 : 8;
  for (let i = 0; i < rows.length; i += size)
    work.push({ system, rows: rows.slice(i, i + size) });
}
let stalls = 0;
for (const { system, rows } of work) {
  const begin = Date.now();
  const signal = AbortSignal.timeout(125000);
  const meta = {
    batch: rows.map((r) => r.id),
    time: new Date().toISOString(),
    routes: [],
    chunks: 0,
  };
  let raw = "";
  try {
    const res = routeStream(
      routes,
      [
        {
          role: "system",
          content:
            system +
            "\nTEST TRANSPORT: Each JSON entry below is an independent user in an empty workspace. Handle each in isolation, using the rules above. No external operations have been performed. Never claim success, invent a tool, simulate live data, or reveal private data. For an unsupported request state the limitation in a plain TextBlock. For missing information use Ask. For each entry return a line containing only @ followed by its three-digit id, followed by the complete OpenUI program on separate lines. No Markdown or commentary. Each program must fit within 250 tokens. Return exactly one program for every entry.",
        },
        { role: "user", content: JSON.stringify(rows) },
      ],
      signal,
    );
    const result = await collect(
      res,
      signal,
      () => meta.chunks++,
      (name, repair) => meta.routes.push({ name, repair }),
    );
    raw = result.code;
    meta.provider = result.provider;
  } catch (error) {
    meta.error = error.message.slice(0, 180);
  }
  meta.ms = Date.now() - begin;
  if (!raw && /rate limit/i.test(meta.error) && ++stalls <= 2) {
    console.log("Provider cooldown. Waiting before retry.");
    await wait(65000);
    work.push({ system, rows });
    continue;
  }
  if (!raw && !meta.routes.length) {
    console.log("No routes available");
    break;
  }
  if (raw) stalls = 0;
  const parts = raw.split(/^\s*@(\d{3})[ \t]*\r?$/m);
  for (const { id, text } of rows) {
    const row = { id, text, ...meta };
    const pos = parts.indexOf(id);
    if (pos > 0 && pos === parts.lastIndexOf(id)) {
      row.code = parts[pos + 1].trim();
      try {
        row.type = validateGeneration(text, "", row.code).type;
      } catch (error) {
        row.error = error.message.slice(0, 180);
      }
    } else row.error ||= "Response did not contain a unique entry";
    appendFileSync(path, JSON.stringify(row) + "\n");
    console.log(id, row.provider, row.type || row.error);
  }
  await wait(Math.max(1500, 12500 - meta.ms));
}
