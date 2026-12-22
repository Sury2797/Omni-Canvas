import { test } from "node:test";
import assert from "node:assert/strict";
import { armLookup, publicLookup, takeLookup } from "../lib/auto-lookup";
import { chooseSource, autoRead } from "../lib/auto-read";
import { createServices } from "../lib/services";
import { DatabaseSync } from "node:sqlite";
const query = "Find the latest news about solar energy";
test("only explicit public lookups arm a single transient launch", () => {
  for (const raw of [
    "Build a news dashboard",
    "Show my latest emails",
    "Find recent articles about my account",
    "Search the web for a@example.org",
    "Open Monid",
    "Find the latest news and send it",
    "Find current prices without going online",
  ])
    assert.equal(publicLookup(raw), false, raw);
  armLookup("item", query);
  assert.equal(takeLookup("item", query), true);
  assert.equal(takeLookup("item", query), false);
});
test("planner selects sources, rejects invented search terms and respects cancellation", async (t) => {
  const prior = { ...process.env };
  t.after(() => {
    process.env = prior;
  });
  Object.assign(process.env, {
    GEMINI_FREE_ONLY: "yes",
    GEMINI_API_KEY: "test",
  });
  const plan = { source: "web", query: "solar energy" };
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      choices: [{ message: { content: JSON.stringify(plan) } }],
    }),
  );
  const ctrl = new AbortController();
  assert.deepEqual(await chooseSource(query, ctrl.signal, true), plan);
  plan.query = "invented";
  assert.equal((await chooseSource(query, ctrl.signal, true)).source, "news");
  assert.equal(
    (await chooseSource("Find research papers on robotics", ctrl.signal, false))
      .source,
    "research_paper",
  );
  ctrl.abort();
  await assert.rejects(chooseSource(query, ctrl.signal, true));
});
test("automatic search blocks price drift and cancellation before execution", async () => {
  const db = new DatabaseSync(":memory:");
  let reads = 0,
    runs = 0;
  const service = createServices(
    db,
    { reads: "tinyfish:/free/search", maxUSD: "0", key: "test" },
    async (url) => {
      if (String(url).endsWith("/run")) runs++;
      return Response.json({
        provider: "tinyfish",
        endpoint: "/free/search",
        price: {
          amount: reads++ === 0 ? 0 : 0.01,
          currency: "USD",
          type: "PER_CALL",
        },
        input: {
          queryParams: {
            type: "object",
            required: ["query"],
            properties: {
              query: { type: "string" },
              domain_type: { type: "string" },
            },
          },
        },
      });
    },
  );
  const ctrl = new AbortController();
  const read = () =>
    autoRead(
      service,
      crypto.randomUUID(),
      "item",
      query,
      ctrl.signal,
      false,
      () => {},
    );
  assert.equal((await read()).receipt?.state, "changed");
  ctrl.abort();
  await assert.rejects(read());
  assert.equal(runs, 0);
  assert.equal(reads, 2);
  db.close();
});
