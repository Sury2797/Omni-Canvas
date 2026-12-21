// Browser rendering and routing only. Replay recorded AI responses against
// synthetic empty workspaces. Optional in-memory rooms use loopback only.
import { chromium } from "playwright";
import { readFileSync, appendFileSync, existsSync } from "node:fs";
import { strict as assert } from "node:assert";
import { setTimeout as wait } from "node:timers/promises";
const base = process.env.BASE_URL;
assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
const dir = "../qa/generative/";
function records(file) {
  return new Map(
    (existsSync(dir + file)
      ? readFileSync(dir + file, "utf8")
          .trim()
          .split("\n")
          .filter(Boolean)
      : []
    ).map((line) => {
      const row = JSON.parse(line);
      return [row.id, row];
    }),
  );
}
const done = records("visible-cases.jsonl");
if (process.argv.includes("--all")) done.clear();
if (process.argv.includes("--retry")) {
  for (const [id, result] of done)
    if (
      result.state === "retry" ||
      result.state === "inspect" ||
      result.errors.length
    )
      done.delete(id);
}
const browser = await chromium.launch({ channel: "chrome" });
const start = Date.now();
try {
  while (Date.now() - start < 1200000) {
    const remaining = [...records("catalogue.jsonl").values()].filter(
      (r) =>
        (r.code || r.rejection || r.error) && done.get(r.id)?.source !== r.time,
    );
    if (!remaining.length) {
      if (!process.argv.includes("--follow") || done.size === 250) break;
      await wait(8000);
      continue;
    }
    const context = await browser.newContext({
      serviceWorkers: "block",
      viewport: { width: 1300, height: 870 },
    });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    const errors = [];
    let current,
      requests = 0;
    page.on("pageerror", (error) => errors.push(error.message.slice(0, 180)));
    await page.route("**/*", (r) => {
      const req = r.request();
      const url = new URL(req.url());
      if (url.origin !== base) return r.abort();
      if (url.pathname === "/api/generate") {
        if (req.method() === "GET")
          return r.fulfill({ json: { models: ["Auto cloud"] } });
        requests++;
        if (!current.code)
          return r.fulfill({
            contentType: "text/event-stream",
            headers: { "X-Omni-Stream": "cloud" },
            body:
              "data: " +
              JSON.stringify({
                error: current.rejection ? "invalid" : "unavailable",
              }) +
              "\n\n",
          });
        const data = JSON.stringify({
          choices: [{ delta: { content: current.code } }],
        });
        return r.fulfill({
          contentType: "text/event-stream",
          body: "data: " + data + "\n\ndata: [DONE]\n\n",
        });
      }
      if (
        base === "http://127.0.0.1:3217" &&
        process.env.OMNI_TEST_LOCAL_ROOM === "yes" &&
        url.pathname === "/api/room"
      )
        return r.continue();
      if (url.pathname.startsWith("/api/") || req.method() !== "GET")
        return r.fulfill({ status: 403, body: "" });
      return r.continue();
    });
    await page.goto(base, { waitUntil: "domcontentloaded", timeout: 60000 });
    const input = page.getByRole("textbox", { name: "Command", exact: true });
    await input.waitFor({ timeout: 45000 });
    for (const row of remaining.slice(0, 12)) {
      current = row;
      requests = 0;
      errors.length = 0;
      const result = { id: row.id, source: row.time };
      try {
        await input.fill(row.text);
        await input.press("Enter");
        const canvas = page.getByRole("article");
        const output = page
          .locator('[data-testid="answer"]:visible')
          .or(canvas)
          .first();
        await output.waitFor({ timeout: 6000 });
        await page
          .locator(".stream:visible")
          .waitFor({ state: "hidden", timeout: 6000 });
        await wait(120);
        result.summary = (await output.innerText()).slice(0, 180);
        result.state = (await page
          .getByRole("button", { name: "Retry", exact: true })
          .count())
          ? "retry"
          : (await canvas.count())
            ? "canvas"
            : "answer";
      } catch (error) {
        result.state = "inspect";
        result.detail = error.message.slice(0, 180);
      }
      result.requests = requests;
      result.errors = [...errors];
      appendFileSync(
        dir + "visible-cases.jsonl",
        JSON.stringify(result) + "\n",
      );
      done.set(row.id, result);
      console.log(row.id, result.state, requests, errors.length);
      if (errors.length || result.state === "inspect") break;
      await page.getByRole("button", { name: "New tab", exact: true }).click();
    }
    await context.close();
  }
} finally {
  await browser.close();
}
