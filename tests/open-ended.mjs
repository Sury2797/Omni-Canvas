import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
const origin = process.env.BASE_URL ?? "http://127.0.0.1:3211";
const live = process.env.OMNI_LIVE_FREE === "1";
const deployed = origin === "https://omnicanvas-air.onrender.com";
assert.ok(deployed ? live : /^http:\/\/127\.0\.0\.1:\d+$/.test(origin));
const dir = "../qa/open-ended/";
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    colorScheme: "light",
  });
  const errors = [],
    posts = [];
  // Chrome can discard the network inspector's copy of a finished SSE body.
  await page.addInitScript(() => {
    const send = window.fetch;
    window.fetch = async (...args) => {
      const response = await send(...args);
      if (response.url.endsWith("/api/generate") && args[1]?.method === "POST")
        window.lastGeneration = response.clone().text();
      return response;
    };
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/api/generate"))
      posts.push(r.postDataJSON());
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const cmd = page.getByLabel("Command", { exact: true });
  const ask = async (text) => {
    const start = Date.now();
    await page.evaluate(() => {
      window.lastGeneration = undefined;
    });
    const response = page.waitForResponse(
      (r) =>
        r.request().method() === "POST" && r.url().endsWith("/api/generate"),
      { timeout: 20000 },
    );
    await cmd.fill(text);
    await cmd.press("Enter");
    const res = await response;
    await page.waitForFunction(() => !!window.lastGeneration);
    const stream = await page.evaluate(() => window.lastGeneration);
    console.log(
      res.status(),
      Date.now() - start,
      "ms",
      Array.from(stream.matchAll(/"omniRoute":"(\w+)"/g), (m) => m[1]),
      stream.split('"delta"').length - 1,
      "fragments",
    );
    await page.locator(".stream").waitFor({ state: "hidden", timeout: 125000 });
    await page.waitForTimeout(350);
    console.log((await page.locator("main").innerText()).slice(-650));
    assert.equal(res.status(), 200);
    assert.match(stream, /\[DONE\]/);
  };
  const code =
    'root = Sheet([title,rate,graph])\ntitle = TextBlock("Loom output")\nrate = Field("Weaving speed (cm/h)","number",true,"")\ngraph = Plot("Ribbon (cm)","Time (h)","rate*x","0","8")';
  if (!live)
    await page.route("**/api/generate", (r) =>
      r.fulfill({
        contentType: "text/event-stream",
        body:
          "data: " +
          JSON.stringify({ choices: [{ delta: { content: code } }] }) +
          "\n\ndata: [DONE]\n\n",
      }),
    );
  await page.goto(origin, { timeout: 120000 });
  if (deployed || process.env.GUEST === "1")
    await button("Open free workspace").click();
  await button("Auto cloud").waitFor({ timeout: 20000 });
  const article = page.locator("article[data-id]").first();
  const prompt = deployed
    ? "Create a loom calculator with editable weaving speed in cm per hour and hours, and calculate the length of ribbon in centimeters."
    : "How much ribbon could I weave? Show me an interactive line graph of ribbon length in cm against time from 0 to 8 hours, with one editable weaving speed in cm per hour. Use a continuous curve with a movable probe.";
  await ask(prompt);
  assert.equal(posts[0].model, "Auto cloud");
  assert.equal(posts[0].base, "");
  const inputs = article.locator("input[type=number]");
  await inputs.first().fill("15", { timeout: 5000 });
  if (deployed) {
    await inputs.nth(1).fill("4");
    await article
      .getByText("60", { exact: true })
      .first()
      .waitFor({ timeout: 5000 });
    await inputs.nth(1).fill("6");
    await article.getByText("90", { exact: true }).first().waitFor({ timeout: 5000 });
    assert.equal(posts.length, 1);
  } else {
    const slider = article.locator("input[type=range]").last();
    await slider.press("End");
    await article
      .locator("figure output")
      .getByText("120", { exact: true })
      .first()
      .waitFor({ timeout: 4000 });
    await inputs.first().fill("7");
    await article
      .locator("figure output")
      .getByText("56", { exact: true })
      .first()
      .waitFor({ timeout: 4000 });
    assert.match(
      await article.locator("figure svg").first().textContent(),
      /56/,
    );
    assert.equal(posts.length, 1);
  }
  const name = deployed ? "public" : live ? "live" : "controlled";
  await page.screenshot({ path: dir + name + ".png" });
  if (live && !deployed) {
    const id = await article.getAttribute("data-id");
    await ask(
      "Add a live formula for the length of ribbon in cm at the end of the eight hours. Keep the graph and speed input.",
    );
    assert.ok(posts[1].base.includes("Plot("));
    assert.equal(await article.getAttribute("data-id"), id);
    await article
      .locator("details output")
      .filter({ hasText: "56" })
      .first()
      .waitFor({ timeout: 5000 });
  }
  if (!deployed) {
    await cmd.fill("dark mode");
    await cmd.press("Enter");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(550);
    await page.screenshot({ path: dir + name + "-mobile.png" });
    assert.equal(
      await article
        .locator("figure")
        .first()
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      true,
    );
  }
  await page.reload();
  if (deployed || process.env.GUEST === "1")
    await button("Open free workspace").click();
  await inputs.first().waitFor();
  assert.equal(await inputs.first().inputValue(), deployed ? "15" : "7");
  if (deployed) {
    assert.equal(await inputs.nth(1).inputValue(), "6");
    await article.getByText("90", { exact: true }).first().waitFor({ timeout: 5000 });
    assert.equal(posts.length, 1);
  }
  assert.deepEqual(errors, []);
  console.log(name, "recalculation and persistence passed");
} finally {
  await browser.close();
}
