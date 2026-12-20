import { chromium } from "playwright";
import { createServer } from "node:http";

import assert from "node:assert/strict";
const base = process.env.BASE_URL || "http://127.0.0.1:3211";
const browser = await chromium.launch({ channel: "chrome" });
const server = createServer();
let finish;
const ready = new Promise((resolve) => {
  finish = resolve;
});
server.on("request", async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", base);
  res.setHeader("Access-Control-Allow-Headers", "content-type");
  if (req.method === "OPTIONS") return res.end();
  res.setHeader("Content-Type", "text/event-stream");
  const send = (content) =>
    res.write(
      "data: " +
        JSON.stringify({
          id: "f",
          object: "chat.completion.chunk",
          choices: [{ index: 0, delta: { content } }],
        }) +
        "\n\n",
    );
  send(
    'root = Sheet([title,name,score])\ntitle = TextBlock("Workshop feedback","ShinyText")\nname = Field("Subject","text",true,"")\n',
  );
  if (!interrupted) {
    interrupted = true;
    await stopFirst;
    return res.end();
  }
  await ready;
  for (let i = 0; i < 100; i++) {
    send(" ");
    await new Promise((r) => setTimeout(r, 10));
  }
  send('score = Field("Rating","number",true,"","","PeekRating")');
  res.end("data: [DONE]\n\n");
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
let interrupted = false,
  interrupt;
const stopFirst = new Promise((resolve) => (interrupt = resolve));
const url = "http://127.0.0.1:" + server.address().port;
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => {
  errors.push(e.message);
  console.log(e.message);
});
page.setDefaultTimeout(18000);
const cmd = page.getByLabel("Command", { exact: true });
const ask = async (text) => {
  await cmd.fill(text);
  await cmd.press("Enter");
};
const shot = (name) =>
  page.screenshot({ path: "../qa/evidence/" + name + ".png" });
const button = (name) => page.getByRole("button", { name, exact: true });
try {
  await page.addInitScript((url) => {
    const original = window.fetch;
    window.fetch = (input, opts) =>
      input === "/api/generate"
        ? opts?.method === "POST"
          ? original(url, opts)
          : Promise.resolve(Response.json({ models: ["Fixture"] }))
        : original(input, opts);
  }, url);
  await page.goto(base, { waitUntil: "networkidle", timeout: 90000 });
  await shot("bits-start");
  console.log(
    "initial JS",
    await page.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .filter((e) => e.name.includes(".js"))
        .reduce((n, e) => n + e.decodedBodySize, 0),
    ),
  );
  await page.locator(".model-picker:visible").first().click();
  await button("Fixture").click();
  await ask("Create a workshop rating form");
  const field = page.getByLabel("Subject");
  await field.fill("Design workshop");
  interrupt();
  await page
    .getByTestId("answer")
    .getByText(/interrupted/i)
    .first()
    .waitFor();
  assert.equal(await cmd.inputValue(), "Create a workshop rating form");
  assert.equal(await page.locator("article").count(), 0);
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await cmd.inputValue(), "Create a workshop rating form");
  await cmd.press("Enter");
  await field.waitFor();
  assert.equal(await field.inputValue(), "Design workshop");
  await field.focus();
  await field.evaluate((el) => {
    el.setSelectionRange(2, 6);
    el.dispatchEvent(
      new CompositionEvent("compositionstart", { bubbles: true }),
    );
  });
  finish();
  await page.waitForTimeout(1350);
  assert.equal(await page.locator("article").count(),0,"composition holds final commit");
  assert.deepEqual(
    await field.evaluate((el) => [
      document.activeElement === el,
      el.selectionStart,
      el.selectionEnd,
    ]),
    [true, 2, 6],
  );
  await field.evaluate((el) =>
    el.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true })),
  );
  await page
    .locator('[data-control="PeekRating"] [role=radio]')
    .first()
    .waitFor();
  assert.equal(await field.inputValue(), "Design workshop");
  assert.deepEqual(
    await field.evaluate((el) => [
      document.activeElement === el,
      el.selectionStart,
      el.selectionEnd,
    ]),
    [true, 2, 6],
  );
  await page
    .locator('[data-control="PeekRating"] [role=radio]')
    .first()
    .click();
  await shot("bits-rating");
  await page.reload();
  await field.waitFor();
  assert.equal(await field.inputValue(), "Design workshop");
  assert.equal(
    await page.evaluate(() =>
      Object.keys(sessionStorage).some((key) =>
        key.startsWith("omni.generation."),
      ),
    ),
    false,
  );
  await button("Review").click();
  await page.getByText("Review response").waitFor();
  await button("Edit").click();
  await button("Saved exports").click();
  await page.getByText(/Export a board/).waitFor();
  for (const width of [360, 390, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: 820 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (width === 390) await shot("bits-phone");
  }
  assert.deepEqual(errors, []);
  console.log(
    "Real SSE from test fixture, focus, selection, rating, reload and five viewport widths passed",
  );
} catch (e) {
  console.error((await page.locator("body").innerText()).slice(-620));
  await shot("bits-error");
  throw e;
} finally {
  finish();
  server.closeAllConnections();
  server.close();
  await browser.close();
}
