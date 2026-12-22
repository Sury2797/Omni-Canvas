import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

test("hosted Monid isolates receipts, verifies grants and refuses paid calls", async (t) => {
  const origin = "https://test.example.org",
    id = "canvas-one",
    client = randomUUID();
  const prior = { ...process.env };
  t.after(() => {
    process.env = prior;
  });
  Object.assign(process.env, {
    NEXT_PUBLIC_OMNI_HOSTED: "yes",
    OMNI_ORIGIN: origin,
    OMNI_OWNER_ID: "owner",
    NEXT_PUBLIC_SUPABASE_URL: "https://auth.example.org",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
    MONID_API_KEY: "test-server-secret",
    MONID_MAX_USD: "20",
    MONID_READ_ENDPOINTS: "demo:/lookup,tinyfish:/free/search",
  });
  const { POST } = await import("../app/api/monid/route");
  const tool = {
    provider: "demo",
    providerName: "Demo",
    endpoint: "/lookup",
    description: "Public records",
    inputSchema: {
      type: "object",
      properties: { topic: { type: "string" } },
      required: ["topic"],
    },
  };
  let amount = 0,
    runs = 0;
  t.mock.method(
    globalThis,
    "fetch",
    async (url: RequestInfo | URL, init?: RequestInit) => {
      assert.equal(
        new Headers(init?.headers).get("authorization"),
        "Bearer test-server-secret",
      );
      const item = {
        ...tool,
        price: { currency: "USD", amount, type: "PER_CALL" },
      };
      if (String(url).endsWith("/discover"))
        return Response.json({
          results: [
            { provider: "broken" },
            { ...item, providerName: null, description: null },
            { ...item, endpoint: "/alternative", price: null },
          ],
        });
      if (String(url).endsWith("/inspect")) {
        const request = JSON.parse(String(init?.body));
        if (request.provider === "tinyfish")
          return Response.json({
            ...request,
            price: {
              type: "PER_CALL",
              amount: { value: amount, currency: "USD" },
            },
            input: {
              queryParams: {
                $schema: "https://json-schema.org/draft/2020-12/schema",
                type: "object",
                properties: {
                  query: { type: "string" },
                  after_date: { type: "string", pattern: "date" },
                },
                required: ["query"],
              },
            },
          });
        return Response.json(item);
      }
      assert.ok(String(url).endsWith("/run"));
      runs++;
      return Response.json(
        { ...tool, runId: "job1", status: "RUNNING" },
        { status: 202 },
      );
    },
  );
  async function post(body: object, scope = client, source = origin) {
    const text = JSON.stringify({ id, ...body });
    const r = await POST(
      new Request(origin + "/api/monid", {
        method: "POST",
        headers: {
          host: "test.example.org",
          origin: source,
          "x-omni-guest": "1",
          "x-omni-services": scope,
          "content-type": "application/json",
          "content-length": String(Buffer.byteLength(text)),
        },
        body: text,
      }),
    );
    const json = await r.json();
    assert.ok(!JSON.stringify(json).includes("test-server-secret"));
    return { status: r.status, ...json };
  }
  assert.equal(
    (await post({ action: "list" }, client, "https://outside.example.org"))
      .status,
    403,
  );
  assert.equal((await post({ action: "schedule" })).status, 400);
  assert.equal((await post({ action: "list" })).cap, 0);
  assert.equal(
    (await post({ action: "discover", query: "weather" })).tools.length,
    2,
  );
  const lookup = {
    action: "inspect",
    provider: "tinyfish",
    endpoint: "/free/search",
  };
  const search = await post(lookup);
  assert.equal(search.quote.block, "");
  const review = { action: "review", quote: search.quote.id };
  assert.ok(
    (
      await post({
        ...review,
        input: { queryParams: { query: "weather", after_date: "date" } },
      })
    ).error,
  );
  const searchInput = { queryParams: { query: "weather" } };
  const approved = await post({ ...review, input: searchInput });
  assert.equal(approved.receipt.state, "review");
  amount = 1;
  assert.equal(
    (
      await post({
        action: "run",
        op: approved.receipt.op,
        approveUSD: 0,
        input: searchInput,
      })
    ).receipt.state,
    "changed",
  );
  assert.equal(runs, 0);
  amount = 0;
  const inspect = { action: "inspect", provider: "demo", endpoint: "/lookup" },
    input = { topic: "rain" };
  const quote = (await post(inspect)).quote.id;
  assert.ok(
    (await post({ action: "review", quote, input }, randomUUID())).error,
  );
  const op = (await post({ action: "review", quote, input })).receipt.op;
  const run = { action: "run", op, approveUSD: 0, input };
  amount = 1;
  assert.equal((await post(run)).receipt.state, "changed");
  assert.equal(runs, 0);
  assert.match((await post(inspect)).quote.block, /limit/);
  amount = 0;
  const next = (await post(inspect)).quote.id;
  await post({ action: "review", quote: next, input });
  assert.equal((await post({ ...run, op: next })).receipt.state, "pending");
  await post({ ...run, op: next });
  assert.equal(runs, 1);
  assert.equal(
    (await post({ action: "list" }, randomUUID())).history.length,
    0,
  );
});
