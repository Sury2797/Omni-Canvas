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
