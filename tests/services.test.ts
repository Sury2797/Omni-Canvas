import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createServices, acceptsLocal, nextWeekday } from "../lib/services";
import { searchJobs, research, jobDefaults } from "../lib/services-search";

const now = Date.parse("2026-12-18T03:30:00Z");
const iso = new Date(now).toISOString();
const identity = { provider: "indeed", endpoint: "/search_jobs" };
const price = { amount: 0.003, type: "PER_CALL", currency: "USD" };
const tool = {
  ...identity,
  providerName: "Indeed",
  description: "Find jobs",
  price,
  inputSchema: {
    type: "object",
    required: ["role"],
    properties: { role: { type: "string" } },
  },
};
const input = { role: "Android" };
const done = {
  ...identity,
  runId: "run1",
  input,
  status: "COMPLETED",
  output: [{ title: "Android developer" }],
  providerResponse: { httpStatus: 200 },
  billing: {
    actualCost: { value: 3000, unit: "MICRO_DOLLAR", currency: "USD" },
  },
  createdAt: iso,
};
const id = "obj1",
  owner = crypto.randomUUID();
const config = {
  key: "test-only",
  maxUSD: "0.003",
  reads: "indeed:/search_jobs",
};

function setup(opts = config) {
  const db = new DatabaseSync(":memory:");
  const calls: string[] = [];
  let inspect = tool;
  let run: () => Response = () => Response.json(done);
  let poll: unknown = done;
  const fetcher: typeof fetch = async (url, init) => {
    const path = new URL(String(url)).pathname;
    calls.push(path);
    if (path === "/v1/inspect") return Response.json(inspect);
    if (path === "/v1/discover") return Response.json({ results: [inspect] });
    if (path === "/v1/run") {
      assert.deepEqual(JSON.parse(String(init?.body)), { ...identity, input });
      return run();
    }
    if (path === "/v1/runs") return Response.json({ items: [done] });
    if (path === "/v1/runs/run1") return Response.json(poll);
    throw Error("Unexpected URL");
  };
  const service = createServices(db, opts, fetcher);
  const send = (body: object) => service.handle(owner, { id, ...body }, now);
  const review = async () => {
    const { quote } = await send({ action: "inspect", ...identity });
    const { receipt } = await send({
      action: "review",
      quote: quote!.id,
      input,
    });
    return { action: "run", op: receipt!.op, approveUSD: 0.003, input };
  };
  return {
    db,
    calls,
    send,
    review,
    service,
    change: (t: typeof tool) => (inspect = t),
    submit: (r: () => Response) => (run = r),
    status: (v: unknown) => (poll = v),
  };
}

test("host, origin and object-owner scope prevent cross-site or guest replay", async () => {
  const headers = new Headers({
    host: "127.0.0.1:3210",
    origin: "http://127.0.0.1:3210",
  });
  assert.ok(acceptsLocal(headers));
  headers.set("origin", "https://elsewhere.invalid");
  assert.ok(!acceptsLocal(headers));
  const { send, service, review, calls } = setup();
  const req = await review();
  await assert.rejects(send({ ...req, id: "obj2" }));
  await assert.rejects(
    service.handle(crypto.randomUUID(), { id, ...req }, now),
  );
  await assert.rejects(service.handle(owner, { id, ...req }, now + 601000));
  await send({ action: "revoke", op: req.op });
  await assert.rejects(send(req));
  assert.ok(!calls.includes("/v1/run"));
});

test("discovery and schema inspection prepare a single reviewed input, including price", async () => {
  const { send, calls } = setup();
  const data = await send({ action: "discover", query: "Find work" });
  assert.equal(data.tools?.[0].provider, "indeed");
  const { quote } = await send({ action: "inspect", ...identity });
  assert.equal(quote?.price?.amount, 0.003);
  for (const bad of [{}, { role: 3 }, { role: "a", hidden: true }])
    await assert.rejects(
      send({ action: "review", quote: quote!.id, input: bad }),
    );
  assert.deepEqual(calls, ["/v1/discover", "/v1/inspect"]);
});

test("default budget, unbounded prices and unapproved endpoints cannot run", async () => {
  for (const opts of [
    { ...config, maxUSD: "0" },
    { ...config, reads: "" },
    config,
  ]) {
    const { change, review, calls } = setup(opts);
    if (opts === config)
      change({ ...tool, price: { ...price, type: "PER_RESULT" } });
    await assert.rejects(review());
    assert.ok(!calls.includes("/v1/run"));
  }
});

test("changed schema or quote invalidates consent, input and fee tampering fail", async () => {
  const { send, review, change, calls } = setup();
  const req = await review();
  await assert.rejects(send({ ...req, input: { role: "other" } }));
  await assert.rejects(send({ ...req, approveUSD: 0 }));
  change({ ...tool, price: { ...price, amount: 0.004 } });
  const { receipt } = await send(req);
  assert.equal(receipt?.state, "changed");
  assert.match(receipt!.message, /0.003.*0.004/);
  assert.ok(!calls.includes("/v1/run"));
});

test("simultaneous submissions and restart never repeat a paid run or leak input", async () => {
  const { send, review, db, calls } = setup();
  const req = await review();
  await Promise.all([send(req), send(req)]);
  const copy = createServices(db, config);
  const { receipt } = await copy.handle(owner, { id, ...req }, now);
  assert.equal(calls.filter((p) => p === "/v1/run").length, 1);
  assert.equal(receipt?.state, "done");
  assert.equal(receipt?.actualUSD, 0.003);
  assert.equal(receipt?.rows[0].title, "Android developer");
  const list = await send({ action: "list" });
  assert.ok(!JSON.stringify(list).includes("Android"));
});

test("202 resumes by ID and Monid completed + provider 404 records a failed lookup", async () => {
  const { send, submit, status, calls, review } = setup();
  submit(() =>
    Response.json(
      { ...identity, status: "RUNNING", runId: "run1" },
      { status: 202 },
    ),
  );
  const req = await review();
  assert.equal((await send(req)).receipt?.state, "pending");
  status({
    ...done,
    providerResponse: { httpStatus: 404 },
    output: null,
    billing: null,
    cost: { value: 0, currency: "USD" },
  });
  const { receipt } = await send({ action: "check", op: req.op });
  assert.equal(receipt?.state, "failed");
  assert.equal(receipt?.actualUSD, 0);
  assert.equal(receipt?.http, 404);
  assert.equal(receipt?.rows.length, 0);
  assert.equal(calls.at(-1), "/v1/runs/run1");
});

test("lost response recovers only from matching history, with no duplicate execution", async () => {
  const { send, submit, review, calls, status } = setup();
  submit(() => {
    throw Error("connection lost");
  });
  const req = await review();
  assert.equal((await send(req)).receipt?.state, "unknown");
  assert.equal((await send(req)).receipt?.state, "unknown");
  await assert.rejects(review(), /unresolved/);
  status({ ...done, input: { role: "iOS" } });
  assert.equal(
    (await send({ action: "check", op: req.op })).receipt?.state,
    "unknown",
  );
  status(done);
  assert.equal(
    (await send({ action: "check", op: req.op })).receipt?.state,
    "done",
  );
  assert.equal(calls.filter((p) => p === "/v1/run").length, 1);
});

const role = {
  jobTitle: "Senior Android Developer",
  companyName: "Example",
  jobGeo: "India",
  url: "https://jobicy.com/jobs/123",
  pubDate: iso,
  jobDescription: "<p>Compose</p>",
};
const jobs = { query: "Android", limit: 30, window: "week" as const };
const publicFetch: typeof fetch = async (url) =>
  String(url).includes("jobicy.com")
    ? Response.json({
        jobs: [
          role,
          { ...role, url: role.url + "?utm_source=feed" },
          {
            ...role,
            companyName: "Other",
            url: "https://jobicy.com/jobs/124",
            jobGeo: "Remote",
          },
          {
            ...role,
            companyName: "Old",
            url: "https://jobicy.com/jobs/125",
            pubDate: "2026-12-10T10:00:00Z",
          },
          {
            ...role,
            jobTitle: "Service Desk Engineer",
            url: "https://jobicy.com/jobs/126",
            jobDescription: "You will use Android.",
          },
          { ...role, url: "javascript:alert(1)" },
        ],
      })
    : new Response("", { status: 503 });

test("jobs report coverage, duplicate removal, evidence and shortfalls despite partial failure", async () => {
  assert.deepEqual(
    jobDefaults("Find 30 remote Android jobs posted this week."),
    jobs,
  );
  const { rows, message } = await searchJobs(jobs, now, publicFetch);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].India, "Yes");
  assert.equal(rows[0].Seniority, "Senior");
  assert.equal(rows[0].Description, "Compose");
  assert.equal(rows[1].India, "Unknown");
  assert.match(message, /28 short/);
  assert.match(message, /Remotive.*503/);
});

test("bounded weekday schedule survives reopening, deduplicates updates and stops", async () => {
  assert.equal(
    new Date(nextWeekday(now)).toISOString(),
    "2026-12-21T03:30:00.000Z",
  );
  const db = new DatabaseSync(":memory:");
  const service = createServices(db, config, publicFetch);
  const { watch } = await service.handle(
    owner,
    { id, action: "schedule", ...jobs, window: "seven", days: 14 },
    now,
  );
  const worker = createServices(db, config, publicFetch);
  assert.equal(
    (await service.handle(owner, { id, action: "list" }, now)).workerOnline,
    false,
  );
  await worker.tick(nextWeekday(now));
  const list = await worker.handle(
    owner,
    { id, action: "list" },
    nextWeekday(now),
  );
  assert.equal(list.workerOnline, true);
  assert.equal(list.watch?.job, watch?.job);
  assert.equal(list.watch?.rows.length, 2);
  await worker.tick(nextWeekday(nextWeekday(now)));
  assert.equal(
    (await worker.handle(owner, { id, action: "list" }, now)).watch?.rows
      .length,
    2,
  );
  await service.handle(owner, { id, action: "stop", job: watch!.job }, now);
  assert.ok(
    !(await worker.handle(owner, { id, action: "list" }, now)).watch?.active,
  );
});

test("research strips markup and preserves a failed source without inventing links", async () => {
  const found = await research("Android", now, async (url) =>
    String(url).includes("wikipedia")
      ? Response.json({
          query: {
            search: [
              {
                pageid: 123,
                title: "Android",
                snippet: "<b>OS</b>",
                timestamp: iso,
              },
            ],
          },
        })
      : new Response("", { status: 429 }),
  );
  assert.equal(found.rows[0].Evidence, "OS");
  assert.equal(found.rows[0].URL, "https://en.wikipedia.org/?curid=123");
  assert.match(found.message, /Crossref.*429/);
});

test("rejects forged route requests without shared state, identity or an approved origin", async () => {
  const { POST } = await import("../app/api/services/route");
  const headers = {
    host: "localhost:3210",
    origin: "https://elsewhere.invalid",
    "content-type": "application/json",
    "x-omni-services": owner,
  };
  const url = "http://localhost:3210/api/services";
  const request = (h: HeadersInit) =>
    new Request(url, { method: "POST", headers: h, body: "{}" });
  assert.equal((await POST(request(headers))).status, 403);
  assert.equal(
    (
      await POST(
        request({
          ...headers,
          origin: "http://localhost:3210",
          "x-omni-services": "",
        }),
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await POST(
        request({
          ...headers,
          origin: "http://localhost:3210",
          "content-length": "50000",
        }),
      )
    ).status,
    413,
  );
});

test("job search coverage distinguishes unverified dates and seniority", async () => {
  const rows = [
    { ...role, jobTitle: "Android developer", pubDate: "unclear" },
    {
      ...role,
      jobTitle: "Android engineer",
      url: "https://jobicy.com/jobs/125",
      jobGeo: "Worldwide except India",
    },
  ];
  const found = await searchJobs({ ...jobs, window: "day" }, now, async () =>
    Response.json({ jobs: rows }),
  );
  assert.equal(found.rows.length, 1);
  assert.equal(found.rows[0].India, "No");
  assert.equal(found.rows[0].Seniority, "Unknown");
  assert.match(found.message, /1 date/);
});

test("grouped Monid inputs preserve routing, currency, validation and idempotency", async () => {
  const db = new DatabaseSync(":memory:");
  const input = { queryParams: { role: "Android" } };
  let money = { value: 0.003, currency: "USD" };
  let key = "";
  const service = createServices(db, config, async (url, init) => {
    if (String(url).endsWith("/inspect"))
      return Response.json({
        ...identity,
        price: { type: "PER_CALL", amount: money },
        input: { queryParams: tool.inputSchema },
      });
    key = new Headers(init?.headers).get("Idempotency-Key") ?? "";
    assert.deepEqual(JSON.parse(String(init?.body)).input, input);
    return Response.json({ ...done, input });
  });
  const send = (body: object) => service.handle(owner, { id, ...body }, now);
  const inspect = () => send({ ...identity, action: "inspect" });
  const quote = (await inspect()).quote!;
  assert.equal(quote.block, "");
  assert.equal(quote.price?.amount, 0.003);
  const review = { action: "review", quote: quote.id };
  await assert.rejects(send({ ...review, input: { role: "wrong group" } }));
  await assert.rejects(
    send({ ...review, input: { queryParams: { role: "a", extra: "no" } } }),
  );
  const op = (await send({ ...review, input })).receipt!.op;
  assert.equal(
    (await send({ action: "run", input, op, approveUSD: 0.003 })).receipt
      ?.state,
    "done",
  );
  assert.equal(key, op);
  money = { value: 0, currency: "EUR" };
  assert.ok((await inspect()).quote?.block);
  db.close();
});
