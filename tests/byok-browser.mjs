import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
const url = process.env.BASE_URL || "http://127.0.0.1:3262";
assert.ok(
  /^http:\/\/127\.0\.0\.1:\d+$/.test(url) ||
    url === "https://omnicanvas-air.onrender.com",
);
const browser = await chromium.launch({ channel: "chrome" });
const directory = "../qa/open-ended/";
mkdirSync(directory, { recursive: true });
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    colorScheme: "light",
  });
  page.setDefaultTimeout(15000);
  const errors = [],
    posts = [];
  const fake = "transient-demo-credential";
  const button = (name) => page.getByRole("button", { name, exact: true });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/generate", (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({
        json: { models: ["Auto cloud", "Groq"], cloud: ["Groq"] },
      });
    posts.push(route.request().postDataJSON());
    const code =
      'root = Sheet([a,b,edge,p,q,r])\na = Field("Orchids","number",true,"")\nb = Field("Roses","number",true,"")\nedge = Border("Flower counts","dashed")\np = Chart("Mix","a|b","donut")\nq = Chart("Trend","a|b","line")\nr = Chart("Totals","a|b","columns")';
    return route.fulfill({
      headers: {
        "X-Omni-Stream": "cloud",
        "Content-Type": "text/event-stream",
      },
      body:
        "data: " +
        JSON.stringify({ choices: [{ delta: { content: code } }] }) +
        "\n\ndata: [DONE]\n\n",
    });
  });
  await page.goto(url, { timeout: 90000 });
  const guest = button("Open free workspace");
  await guest.click();
  await button("Settings").click();
  const disclosure = page
    .locator("summary")
    .filter({ hasText: "Bring your own key" });
  await disclosure.click();
  const form = page
    .locator("form")
    .filter({ has: page.locator("[name=credential]") });
  const select = form.locator("select");
  for (const [name, icon] of [
    ["Groq", "groq"],
    ["OpenRouter", "openrouter"],
    ["Nebius", "nebius"],
    ["Gemini", "gemini"],
  ]) {
    await select.selectOption({ label: name });
    await form.locator('[data-provider="' + icon + '"]').waitFor();
  }
  for (const icon of [
    "gemini",
    "groq",
    "nebius",
    "openrouter",
    "cloud",
    "ollama",
  ]) {
    assert.ok(
      await page.evaluate(async (icon) => {
        const im = new Image();
        im.src = "/providers/" + icon + ".svg";
        await im.decode();
        return im.naturalWidth > 0;
      }, icon),
    );
  }
  await form.scrollIntoViewIfNeeded();
  await page.screenshot({ path: directory + "byok-phone.png" });
  assert.ok(await form.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
  await form.locator("[name=credential]").fill(fake);
  await form.getByRole("checkbox").check();
  await button("Use my Gemini key").click();
  await button("My Gemini").waitFor();
  const cmd = page.getByLabel("Command", { exact: true });
  await cmd.fill("Build a flower comparison tool with line and donut charts");
  await cmd.press("Enter");
  const chart = page.locator('article [data-series="donut"]').first();
  await chart.waitFor();
  const inputs = page.locator("article input[type=number]");
  await inputs.first().fill("30");
  await inputs.nth(1).fill("70");
  await chart.getByText(/30%/).waitFor();
  await inputs.first().fill("70");
  await chart.getByText(/50%/).first().waitFor();
  assert.equal(await page.locator("article [data-series] svg").count(), 3);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].personal.key, fake);
  assert.equal(posts[0].model, "My Gemini");
  await page.setViewportSize({ width: 1280, height: 800 });
  await cmd.fill("dark mode");
  await cmd.press("Enter");
  await page.locator(".saved", { hasText: "Saved locally" }).waitFor();
  await page.screenshot({ path: directory + "series.png" });
  const storage = await page.context().storageState({ indexedDB: true });
  assert.ok(!JSON.stringify(storage).includes(fake));
  assert.ok(
    !(await page.evaluate(() => JSON.stringify(sessionStorage))).includes(fake),
  );
  await page.reload();
  await guest.click();
  await button("Local").waitFor();
  await chart.getByText(/50%/).first().waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Six provider assets, narrow settings, tab key isolation, live charts, theme, and reload passed with intercepted generation.",
  );
} finally {
  await browser.close();
}
