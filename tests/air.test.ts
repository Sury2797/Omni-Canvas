import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync as read, readdirSync as list } from "node:fs";
test("product UI and regenerators reject graphite-era lime and legacy labels", () => {
  const files = ["app", "components", "lib", "scripts"]
    .flatMap((dir) =>
      list(dir, { recursive: true, encoding: "utf8" }).map(
        (f) => dir + "/" + f,
      ),
    )
    .filter((f) => /\.(tsx?|css|svg|mjs)$/.test(f));
  const forbidden =
    /#(?:a2cc16|4d6b00|c7ea46|c5f140|d9f99d)\b|162[, ]+204[, ]+22\b|(?:text|bg|border|ring|fill)-lime-\d+|OMNI(?: Canvas| · | <|   |, or| turns| tries)/i;
  assert.deepEqual(
    files.filter((f) => forbidden.test(read(f, "utf8"))),
    [],
  );
});

import { air, colorRules } from "../lib/air";
import { kinds, limits } from "../lib/workspace";
import {
  components,
  controlTypes,
  mergeProgram,
  readProgram,
} from "../lib/program";
import { effects } from "../lib/effects";
import { collect } from "../lib/stream";
import { bitColors } from "../components/AirBit";
import { loaders } from "../components/effects";

test("all registry entries have an Air renderer or host integration", () => {
  const sources = ["components", "app"].flatMap((dir) =>
    list(dir, { recursive: true, encoding: "utf8" })
      .filter(
        (f) =>
          f.endsWith(".tsx") &&
          !f.startsWith("bits/") &&
          !f.startsWith("bits\\") &&
          !(dir === "components" && f === "Air.tsx"),
      )
      .map((f) => read(dir + "/" + f, "utf8")),
  );
  const ui = sources.join("\n");
  for (const source of sources) {
    assert.doesNotMatch(
      source,
      /import\s*\{[^}]*\bRenderer\b[^}]*\}\s*from\s*["']@openuidev\/react-lang/,
    );
    if (source.includes("defineComponent("))
      assert.match(source, /from ["'][^"']*\/Air["']/);
  }
  const registered = Array.from(
    ui.matchAll(/defineComponent\(\{\s*name:\s*"([^"]+)"/g),
    (m) => m[1],
  );
  assert.deepEqual(registered.sort(), [
    "Actions",
    "Argument",
    "Bars",
    "Border",
    "Chart",
    "Compose",
    "Control",
    "DataControl",
    "DataLens",
    "ExploreRecords",
    "Field",
    "Formula",
    "InlineText",
    "Log",
    "Lookup",
    "Meter",
    "Parameters",
    "Plot",
    "RecordLink",
    "ResultBars",
    "ResultList",
    "ResultView",
    "RunView",
    "SaveRecords",
    "Section",
    "Sheet",
    "Stage",
    "TextBlock",
    "Transcript",
    "WorkspaceTool",
  ]);
  assert.deepEqual(Object.keys(components).sort(), [
    "Bars",
    "Border",
    "Chart",
    "Compose",
    "Field",
    "Formula",
    "Log",
    "Lookup",
    "Meter",
    "Plot",
    "Section",
    "TextBlock",
    "Transcript",
  ]);
  assert.deepEqual(Object.keys(limits).sort(), [...kinds].sort());
  for (const k of kinds) assert.ok(ui.includes('"' + k + '"'), k);
  const inventory = JSON.parse(read("scripts/bits-lock.json", "utf8")).rows.map(
    (r: { id: string }) => r.id,
  );
  const host = [
    "AnimatedList",
    "Folder",
    "Counter",
    "PromptBar",
    "StatusMark",
    "LatticeLoader",
    "CallChip",
    "ThoughtLine",
    "SignalOrb",
    "RefineFrame",
    "WarmTooltip",
    "ContextMeter",
    "SwipeToast",
  ];
  assert.deepEqual(inventory.sort(), [...Object.keys(effects), ...host].sort());
  assert.deepEqual(Object.keys(effects), Object.keys(loaders));
  for (const name of Object.keys(effects))
    assert.ok(
      read("components/effects.ts", "utf8").includes(
        name + ':airBit("' + name + '",',
      ),
      name,
    );
  assert.deepEqual(
    Object.keys(controlTypes).sort(),
    Object.keys(effects)
      .filter((k) => effects[k as keyof typeof effects] === "input")
      .sort(),
  );
  for (const name of host) assert.ok(ui.includes("bits/" + name + '"'), name);
  for (const name of inventory) {
    const source = read("components/bits/" + name + ".tsx", "utf8");
    if (source.includes("createPortal"))
      assert.match(source, /TooltipScope|scopedPortal/);
  }
});
test("both themes expose usable colors to CSS and imperative adapters", () => {
  for (const theme of ["light", "dark"]) {
    const p = air(theme);
    for (const [role, value] of Object.entries(p)) {
      assert.match(value, /^#[\da-f]{6}(?:[\da-f]{2})?$/i, role);
      assert.ok(colorRules().includes(value), role);
    }
    for (const role of [
      "ink",
      "canvas",
      "link",
      "surface",
      "action",
      "focus",
      "rim",
      "shade",
      "overlay",
      "controlEdge",
    ])
      assert.ok(Object.hasOwn(p, role), role);
    assert.deepEqual(
      bitColors(
        "GlideSelect",
        ["surfaceColor", "textColor", "accentColor", "other"],
        p,
      ),
      { surfaceColor: p.surface, textColor: p.ink, accentColor: p.link },
    );
  }
});
test("new schema reorders by ID, rejects style injection and stale edits", () => {
  const base =
    'root = Sheet([origin,mass])\norigin = Field("Provenance","text",true,"")\nmass = Field("Gross mass","number",false,"")';
  const updated = mergeProgram(
    base,
    'root = Sheet([mass,origin])\nmass = Field("Weight in grams","number",false,"")',
    2,
    2,
  );
  assert.deepEqual(
    readProgram(updated).map((b) => b.id),
    ["mass", "origin"],
  );
  assert.throws(() =>
    mergeProgram(
      base,
      'origin = Field("X","text",true,"","","","color:red")',
      2,
      2,
    ),
  );
  assert.throws(() => mergeProgram(base, updated, 2, 3));
});
test("explicit numbered SSE events reject gaps, conflicting retransmits and out of order data", async () => {
  const event = (i: number, content: string) =>
    "id: " +
    i +
    "\ndata: " +
    JSON.stringify({ choices: [{ delta: { content } }] }) +
    "\n\n";
  const readEvents = (body: string) =>
    collect(
      new Response(body + "data: [DONE]\n\n"),
      new AbortController().signal,
      () => {},
    );
  const a = event(1, "A"),
    b = event(2, "B");
  assert.equal((await readEvents(a + a + b)).code, "AB");
  await assert.rejects(readEvents(a + event(3, "C")));
  await assert.rejects(readEvents(a + event(1, "X")));
  await assert.rejects(readEvents(b + a));
});

test("every required custom property in owned styles resolves in both themes", () => {
  const files = ["app", "components"].flatMap((dir) =>
    list(dir, { recursive: true, encoding: "utf8" })
      .filter((name) => name.endsWith(".css"))
      .map((name) => dir + "/" + name),
  );
  const css = files.map((f) => read(f, "utf8")).join("\n");
  const properties = (source: string) =>
    [...source.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]);
  const required = [
    ...new Set([...css.matchAll(/var\((--[\w-]+)\)/g)].map((m) => m[1])),
  ];
  for (const theme of ["light", "dark"] as const) {
    const keys = Object.keys(air(theme)).map(
      (k) => "--" + k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()),
    );
    // Only present during visual viewport contraction, guarded by a root style selector.
    const declared = new Set([...properties(css), ...keys, "--air-height"]);
    assert.deepEqual(
      required.filter((k) => !declared.has(k)),
      [],
      theme,
    );
  }
});

import { prompt } from "../lib/generator";
test("generation derives choices from registered inputs and preserves requested treatments without example records", () => {
  const rules = prompt("Create an entry sheet", "")[0].content;
  for (const name of Object.keys(controlTypes))
    assert.ok(rules.includes(name), name);
  assert.doesNotMatch(rules, /hours \* rate|SpotlightCard|FlyingPosters/);
  const edit = prompt(
    "Add an ElasticSlider and a FlyingPosters treatment",
    'root = Sheet([heading])\nheading = TextBlock("Notes","SpotlightCard")',
  )[0].content;
  assert.match(edit, /FlyingPosters/);
  assert.match(edit, /SpotlightCard/);
  assert.match(edit, /ElasticSlider/);
});
