import test from "node:test";
import assert from "node:assert/strict";
import { reserveCredit } from "../lib/credit";
import { autoRead } from "../lib/auto-read";
import { createServices } from "../lib/services";
import { DatabaseSync } from "node:sqlite";
test("paid job routing reserves before sending, and fails closed on ledger refusal", async (t) => {
  const prev = { ...process.env };
  t.after(() => {
    process.env = prev;
  });
  Object.assign(process.env, {
    MONID_LEDGER_TOKEN: "fixture",
    NEXT_PUBLIC_SUPABASE_URL: "https://fixture.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
    GEMINI_FREE_ONLY: "yes",
    GEMINI_API_KEY: "test",
  });
  let allowed = true,
    balance = 11,
    charges = 0,
    reservations = 0;
  t.mock.method(
    globalThis,
    "fetch",
    async (url: RequestInfo | URL, init?: RequestInit) => {
      if (String(url).includes("wallet/balance"))
        return Response.json({ balance: { currency: "USD", value: balance } });
      if (String(url).includes("reserve_omni_credit")) {
        assert.equal(JSON.parse(String(init?.body)).quote_micros, 150);
        reservations++;
        return Response.json(allowed);
      }
      return Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({ source: "jobs", query: "Android" }),
            },
          },
        ],
      });
    },
  );
  const db = new DatabaseSync(":memory:");
  const service = createServices(
    db,
    {
      key: "test",
      catalog: true,
      maxUSD: "0.02",
      reads: "litescrape:/remoteok/jobs,tinyfish:/free/search",
      reserve: reserveCredit,
    },
    async (url, init) => {
      const { provider, endpoint, input } = JSON.parse(String(init?.body));
      if (String(url).endsWith("/discover/endpoints"))
        return Response.json({
          items: [
            {
              provider: "litescrape",
              endpoint: "/remoteok/jobs",
              providerDisplayName: "Litescrape",
              price: { type: "PER_CALL", amount: 0.00015, currency: "USD" },
            },
            {
              provider: "tinyfish",
              endpoint: "/free/search",
              providerDisplayName: "Tinyfish",
              price: { type: "PER_CALL", amount: 0, currency: "USD" },
            },
          ],
        });
      const paid = provider === "litescrape";
      if (String(url).endsWith("/inspect"))
        return Response.json({
          provider,
          endpoint,
          price: {
            amount: paid ? 0.00015 : 0,
            type: "PER_CALL",
            currency: "USD",
          },
          input: {
            queryParams: {
              type: "object",
              required: paid ? ["q"] : ["query"],
              properties: paid
                ? {
                    q: { type: "string" },
                    limit: { type: "integer" },
                    timeout: { type: "integer" },
                  }
                : {
                    query: { type: "string" },
                    domain_type: { type: "string" },
                  },
            },
          },
        });
      if (paid) {
        assert.equal(reservations, charges + 1);
        charges++;
      } else assert.equal(input.queryParams.query, "remote Android jobs");
      return Response.json({
        provider,
        endpoint,
        input,
        billing: {
          actualCost: {
            currency: "USD",
            value: paid ? 150 : 0,
            unit: "MICRO_DOLLAR",
          },
        },
        runId: "test",
        status: "COMPLETED",
        providerResponse: { httpStatus: 200 },
        output: paid && charges === 2 ? [] : [{ title: "Result" }],
      });
    },
  );
  const run = () =>
    autoRead(
      service,
      crypto.randomUUID(),
      "item",
      "Find remote Android jobs",
      new AbortController().signal,
      true,
      () => {},
    );
  assert.equal((await run()).receipt?.provider, "litescrape");
  // A completed, empty paid search can only fall back to a free search.
  const fallback = (await run()).receipt;
  assert.equal(fallback?.provider, "tinyfish");
  assert.match(fallback?.lookupNote ?? "", /charged \$0\.00015/);
  assert.equal(charges, 2);
  allowed = false;
  assert.equal((await run()).receipt?.provider, "tinyfish");
  balance = 9;
  await assert.rejects(reserveCredit("test", 0.00015));
  await assert.rejects(reserveCredit("test", 0.021));
  assert.equal(charges, 2);
  assert.equal(reservations, 3);
  db.close();
});
