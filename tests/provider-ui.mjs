// Run with node --import tsx tests/provider-ui.mjs. HTTP fixture only. No API keys.
import { chromium } from "playwright";
import { createServices } from "../lib/services.ts";
import { serviceStream } from "../lib/service-stream.ts";
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import assert from "node:assert/strict";
const origin = process.env.BASE_URL || "http://127.0.0.1:3211";
const db = new DatabaseSync(":memory:");
let calls = 0,
  checks = 0;
const identity = { provider: "fixture", endpoint: "/read" };
const tool = {
  ...identity,
  providerName: "Fixture",
  description: "Test provider",
  price: { amount: 0, type: "PER_CALL", currency: "USD" },
  inputSchema: {
    type: "object",
    required: ["topic"],
    properties: {
      topic: { type: "string" },
      range: { type: "string", enum: ["Day", "Week"] },
    },
  },
};
let releaseRun;
const waitForApproval = new Promise((resolve) => {
  releaseRun = resolve;
});
const services = createServices(
  db,
  { key: "fixture", maxUSD: "0", reads: "fixture:/read" },
  async (url, init) => {
    const endpoint = new URL(url).pathname;
    if (endpoint === "/v1/discover") return Response.json({ results: [tool] });
    if (endpoint === "/v1/inspect") return Response.json(tool);
    const receipt = { ...identity, runId: "fixture01" };
    if (endpoint === "/v1/run") {
      calls++;
      await waitForApproval;
      assert.deepEqual(JSON.parse(init.body).input, {
        topic: "Cafe",
        range: "Week",
      });
      return Response.json({ ...receipt, status: "RUNNING" }, { status: 202 });
    }
    if (endpoint === "/v1/runs/fixture01") {
      checks++;
      return Response.json({
        ...receipt,
        status: "COMPLETED",
        providerResponse: { httpStatus: 200 },
        output: [{ Title: "Fixture café", Source: "Local test" }],
      });
    }
    throw Error("Unexpected provider call");
  },
);
const server = createServer(async (req, res) => {
  res.setHeader("access-control-allow-origin", origin);
  res.setHeader(
    "access-control-allow-headers",
    "content-type,x-omni-services,accept",
  );
  if (req.method === "OPTIONS") return res.end();
  let body = "";
  for await (const chunk of req) body += chunk;
  const run = (stage) =>
    services.handle(
      req.headers["x-omni-services"],
      JSON.parse(body),
      Date.now(),
      stage,
    );
  const result =
    req.headers.accept === "application/x-ndjson"
      ? serviceStream(run, (e) => e.message)
      : Response.json(await run());
  res.setHeader("content-type", result.headers.get("content-type"));
  for await (const bytes of result.body) res.write(bytes);
  res.end();
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const browser = await chromium.launch({ channel: "chrome" }),
  page = await browser.newPage({ viewport: { width: 1280, height: 840 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.setDefaultTimeout(17000);
const shot = (name) =>
  page.screenshot({ path: (process.env.EVIDENCE_DIR || "../qa/evidence/") + name + ".png" });
try {
  await page.addInitScript((url) => {
    const original = window.fetch;
    window.fetch = (input, options) =>
      original(input === "/api/services" ? url : input, options);
  }, "http://127.0.0.1:" + server.address().port);
  await page.goto(origin, { waitUntil: "networkidle", timeout: 60000 });
  const command = page.getByRole("textbox", { name: "Command", exact: true });
  await command.fill("Monid search for local events");
  await command.press("Enter");
  const click = (name) => page.getByRole("button", { name }).first().click();
  await click(/Discover tools/);
  await click(/Inspect ·/);
  await page.getByLabel("topic", { exact: false }).fill("Cafe");
  await page.getByLabel("range", { exact: false }).selectOption("Week");
  await shot("fixture-inputs");
  await click(/Review request/);
  assert.equal(calls, 0);
  await click(/Approve once/);
  await page
    .getByText("Rechecking price and schema", { exact: true })
    .waitFor();
  await page.getByRole("button", { name: "Stop waiting" }).waitFor();
  assert.equal(
    await page.getByRole("button", { name: /Create board/ }).count(),
    0,
  );
  await shot("fixture-stages");
  await click(/Toggle theme/);
  await shot("fixture-stages-dark");
  releaseRun();
  await page
    .getByText(/fixture01/)
    .first()
    .waitFor();
  await shot("fixture-pending");
  await click(/Create board/);
  await page.locator("article").nth(1).waitFor();
  await page.reload({ waitUntil: "networkidle" });
  await page.locator("article").nth(1).waitFor();
  await shot("fixture-board");
  assert.equal(checks, 1);
  assert.equal(calls, 1);
  assert.deepEqual(errors, []);
  console.log(
    "Monid fixture passed. OpenUI inputs, review, one execution, 202 polling and a saved board.",
  );
} catch (e) {
  console.log(errors, await page.locator("body").innerText());
  await shot("provider-failure");
  throw e;
} finally {
  releaseRun();
  await browser.close();
  server.closeAllConnections();
  server.close();
  db.close();
}
