import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createServices } from "../lib/services";
import { autoRead } from "../lib/auto-read";
import { chooseLayout, viewCommand, numberValue } from "../lib/result-layout";

test("explicit layout and follow-up controls take precedence over planner defaults", () => {
  assert.equal(chooseLayout("Compare these products", [], "Table"), "Compare");
  assert.equal(
    chooseLayout("Find relevant studies", [{ abstract: "Data" }]),
    "Reader",
  );
  assert.equal(chooseLayout("Show videos as a chart", [], "Gallery"), "Chart");
  assert.equal(viewCommand("Turn this into a timeline"), "Timeline");
  assert.equal(viewCommand("find new videos as a gallery"), undefined);
  assert.equal(numberValue("1,250"), 1250);
  assert.equal(numberValue("2026-02-01"), undefined);
});

test("read-only discovery grants one lookup access to an unknown public provider", async (t) => {
  const prev = { ...process.env };
  const db = new DatabaseSync(":memory:");
  t.after(() => {
    db.close();
    process.env = prev;
  });
  Object.assign(process.env, {
    GEMINI_API_KEY: "test",
    GEMINI_FREE_ONLY: "yes",
  });
  const tool = {
    provider: "science-catalog",
    endpoint: "/public/papers",
    price: { type: "PER_CALL", amount: 0, currency: "USD" },
  };
  let runs = 0;
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              source: "catalog",
              choice: 0,
              query: "coral",
              layout: "Timeline",
            }),
          },
        },
      ],
    }),
  );
  const service = createServices(
    db,
    { catalog: true, key: "fixture", maxUSD: "0.02", reads: "" },
    async (url, init) => {
      const request = JSON.parse(String(init?.body));
      if (String(url).endsWith("/discover/endpoints")) {
        assert.equal(request.readonly, true);
        return Response.json({
          items: [{ ...tool, endpoint: "/personal/contacts" }, tool],
        });
      }
      if (String(url).endsWith("/inspect"))
        return Response.json({
          ...tool,
          input: {
            queryParams: {
              type: "object",
              properties: { topic: { type: "string" } },
              required: ["topic"],
            },
          },
        });
      runs++;
      assert.deepEqual(request.input, { queryParams: { topic: "coral" } });
      return Response.json({
        ...request,
        status: "COMPLETED",
        providerResponse: { httpStatus: 200 },
        runId: "fixture",
        output: { results: [{ title: "Reef", date: "2024-03-01" }] },
      });
    },
  );
  const owner = crypto.randomUUID();
  const reply = await autoRead(
    service,
    owner,
    "item",
    "Find free research papers about coral",
    new AbortController().signal,
    true,
    () => {},
  );
  assert.equal(reply.receipt?.state, "done");
  assert.equal(reply.receipt.layout, "Timeline");
  assert.equal(runs, 1);
  const fresh = await service.handle(owner, {
    action: "inspect",
    id: "item",
    ...tool,
  });
  assert.ok(fresh.quote?.block);
});
