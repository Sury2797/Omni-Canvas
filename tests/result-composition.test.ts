import { chooseSource, namedFreeSource } from "../lib/auto-read";
import { publicLookup } from "../lib/auto-lookup";
import { resolveDesign } from "../lib/composition";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyControls,
  compose,
  editDesign,
  program,
} from "../lib/composition";
import { makeBoard } from "../lib/board";
import { bindSearch, verifiedInput } from "../lib/catalog";
import type { Quote } from "../lib/services";
const board = makeBoard(
  [
    { title: "A", views: "35", channel: "East" },
    { title: "B", views: "57", channel: "West" },
    { title: "C", views: "3", channel: "East" },
  ],
  "test",
  "table",
);
test("multiple controls narrow every block without modifying input rows", () => {
  const plan = compose(board, "Gallery", [
    { kind: "Filter", field: "channel" },
    { kind: "Range", field: "views" },
    { kind: "Chart", field: "views" },
    { kind: "Gallery" },
  ]);
  assert.deepEqual(
    applyControls(board.rows, plan, { 0: "East", 1: "10" }).map(
      (r) => r.values.title,
    ),
    ["A"],
  );
  assert.equal(board.rows.length, 3);
  assert.match(program(plan), /DataControl\(1\)/);
  assert.match(program(plan), /ResultBars\(2\)/);
  assert.equal(
    editDesign("add an average of views", board, plan, "Gallery")?.[0].field,
    "views",
  );
  assert.equal(
    editDesign("remove the chart", board, plan, "Gallery")?.length,
    3,
  );
  assert.equal(
    editDesign("add a new product", board, plan, "Gallery"),
    undefined,
  );
});
test("model and provider data cannot inject arbitrary component code", () => {
  const p = compose(board, "Reader", [
    { kind: "Chart", field: "x)\\nroot=Fake(" },
    { kind: "Reader" },
  ]);
  assert.ok(!program(p).includes("Fake"));
  assert.ok(
    !program(compose(board, "Reader", [{ kind: "Fake" }])).includes("Fake"),
  );
});
test("bind only inspected public parameters within bounds", () => {
  const quote = {
    inputSchema: {
      properties: {
        body: {
          properties: {
            query: { type: "string" },
            location: { type: "string" },
            limit: { type: "integer" },
          },
        },
      },
    },
  } satisfies Pick<Quote, "inputSchema">;
  const input = bindSearch(quote, "parks", {
    location: "Berlin",
    limit: "4",
    country: "UK",
  });
  assert.deepEqual(input, {
    body: { query: "parks", location: "Berlin", limit: 4 },
  });
  assert.deepEqual(verifiedInput(quote, input!), input);
  assert.deepEqual(
    bindSearch(quote, "parks", { limit: "300", location: "https://host" }),
    { body: { query: "parks" } },
  );
});

test("separate public search topics from the requested interface", async () => {
  const input =
    "Find free YouTube videos about coral reefs with a channel filter, average views and a gallery";
  const signal = new AbortController().signal;
  assert.equal((await chooseSource(input, signal, false)).query, "coral reefs");
  assert.equal(
    (
      await chooseSource(
        "Create a timeline of free news about renewable energy with a publisher filter",
        signal,
        false,
      )
    ).query,
    "renewable energy",
  );
  assert.equal(
    (
      await chooseSource(
        "Find free news about artists with disabilities",
        signal,
        false,
      )
    ).query,
    "artists with disabilities",
  );
  assert.equal(
    publicLookup("Create a gallery of free videos about my account"),
    false,
  );
  for (const plan of [undefined, [{ kind: "Reader" as const }]]) {
    const blocks = resolveDesign(board, "Gallery", input, plan);
    assert.deepEqual(
      blocks.find((b) => b.kind === "Average"),
      { kind: "Average", field: "views" },
    );
    assert.ok(blocks.some((b) => b.kind === "Gallery"));
    assert.ok(blocks.some((b) => b.kind === "Filter" && b.field === "channel"));
  }
  assert.ok(
    !resolveDesign(board, "Gallery", "average salary").some(
      (b) => b.kind === "Average",
    ),
  );
});
test("preserve valid AI composition with an unfamiliar layout label", async (t) => {
  const env = { ...process.env };
  t.after(() => {
    process.env = env;
  });
  Object.assign(process.env, {
    GEMINI_FREE_ONLY: "yes",
    GEMINI_API_KEY: "test",
  });
  const design = [{ kind: "Average", field: "views" }, { kind: "Gallery" }];
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              source: "catalog",
              query: "coral reefs",
              layout: "Custom",
              design,
            }),
          },
        },
      ],
    }),
  );
  const plan = await chooseSource(
    "Find free videos about coral reefs",
    new AbortController().signal,
    true,
  );
  assert.deepEqual("design" in plan && plan.design, design);
});

test("respect explicitly named free providers without promoting paid searches", () => {
  const tools = [
    {
      provider: "sft",
      endpoint: "/free/youtube/search",
      price: { amount: 0.01 },
    },
    { provider: "sft", endpoint: "/free/youtube/search", price: { amount: 0 } },
  ] as import("../lib/services").Tool[];
  assert.equal(
    namedFreeSource("Find free YouTube videos about coral reefs", tools),
    1,
  );
  assert.equal(namedFreeSource("Find free news about YouTube", tools), -1);
  assert.equal(
    namedFreeSource("Find YouTube videos about coral reefs", tools.slice(0, 1)),
    -1,
  );
});
