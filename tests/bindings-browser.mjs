import { chromium } from "playwright";
import assert from "node:assert/strict";
const live = process.env.OMNI_LIVE_FREE === "1";
const origin = process.env.BASE_URL || "http://127.0.0.1:3262";
assert.ok(
  live
    ? origin === "https://omnicanvas-air.onrender.com"
    : /^http:\/\/127.0.0.1:\d+$/.test(origin),
);
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1280, height: 852 } });
const cmd = page.getByLabel("Command", { exact: true });
const errors = [],
  requests = [];
const ask = async (text) => {
  await cmd.fill(text);
  await cmd.press("Enter");
};
const btn = (name) => page.getByRole("button", { name, exact: true });
const article = page.locator("article").first();
const field = article.locator("input[data-statement]").first();
const queries = article.locator('input[type="search"]');
page.on("pageerror", (e) => errors.push(e.message));
page.on("response", (r) => {
  if (r.url().endsWith("/api/generate")) console.log("model", r.status());
});
page.on("request", (r) => {
  if (/wikipedia.org|crossref.org/.test(r.url())) requests.push(r.url());
});
try {
  if (!live) {
    await page.route("**/api/generate", (r) => {
      if (r.request().method() === "GET")
        return r.fulfill({ json: { models: ["Auto cloud"] } });
      const content = r.request().postDataJSON().base
        ? 'root = Sheet([topic,wiki,papers,notes])\nnotes = Field("Reading notes","long",false,"")'
        : 'root = Sheet([topic,wiki,papers])\ntopic = Field("Public topic","text",false,"")\nwiki = Lookup("Articles","links","{topic}")\npapers = Lookup("Research","papers","{topic}")';
      return r.fulfill({
        contentType: "text/event-stream",
        body:
          "data: " +
          JSON.stringify({ choices: [{ delta: { content } }] }) +
          "\n\ndata: [DONE]\n\n",
      });
    });
  }
  await page.goto(origin, { timeout: 100000 });
  await btn("Open free workspace").click();
  await btn("Auto cloud").waitFor({ timeout: 15000 });
  const t = Date.now();
  await ask(
    "Build an interactive reading desk. Add one editable text field named Public topic. Bind two Lookup searches to that field, one for Wikipedia links and another for Crossref papers. Both must use the same field ID in braces as the entire query.",
  );
  await queries.nth(1).waitFor({ timeout: 100000 });
  console.log("Generated", Date.now() - t);
  await field.fill("lunar geology");
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll("article input[type=search]")].filter(
        (x) => x.value === "lunar geology",
      ).length === 2,
    null,
    { timeout: 4000 },
  );
  assert.equal(requests.length, 0);
  if (live) await page.waitForTimeout(10500);
  await ask(
    "Add a multiline field labeled Reading notes below both searches. Keep the topic and existing search bindings.",
  );
  await article.locator("textarea").first().waitFor({ timeout: 100000 });
  assert.equal(await field.inputValue(), "lunar geology");
  await field.fill("solar eclipse");
  await article
    .getByRole("button", { name: "Search", exact: true })
    .first()
    .click();
  await article.getByRole("link").first().waitFor({ timeout: 20000 });
  assert.ok(requests.some((x) => /solar(\+|%20)eclipse/i.test(x)));
  await page.screenshot({
    path: "../qa/linked-" + (live ? "live" : "fixture") + ".png",
  });
  await page.waitForTimeout(1000);
  await page.reload();
  await btn("Open free workspace").click();
  await queries.nth(1).waitFor();
  assert.equal(await field.inputValue(), "solar eclipse");
  assert.deepEqual(errors, []);
  console.log("Shared input, explicit fetch, named edit and reload passed");
} finally {
  console.log(errors, (await page.locator("body").innerText()).slice(-600));
  await browser.close();
}
