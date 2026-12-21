import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const evidence = process.env.AIR_EVIDENCE_DIR || "../qa/open-ended/";
mkdirSync(evidence, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({
  colorScheme: "dark",
  viewport: { width: 1280, height: 840 },
});
const errors = [];
let calls = 0;
let wiki = 0;
page.on("pageerror", (e) => errors.push(e.message));
page.on("request", (r) => {
  if (r.url().endsWith("/api/generate") && r.method() === "POST") calls++;
  if (r.url().startsWith("https://en.wikipedia.org/")) wiki++;
});
const button = (name, scope = page) =>
  scope.getByRole("button", { name, exact: true });
const cmd = page.getByLabel("Command", { exact: true });
const send = async (text) => {
  await cmd.fill(text);
  await cmd.press("Enter");
};
const guest = async () => {
  await page.getByText("Continue With Guest", { exact: true }).click();
  await cmd.waitFor();
};
const shot = (name) =>
  page.screenshot({
    path: evidence + name + ".png",
  });
const tab = () => button("New tab").click();
page.setDefaultTimeout(15000);
try {
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:3262", {
    timeout: 90000,
  });
  await guest();
  await button("Add files and sources").click();
  await page.getByRole("option", { name: /Wikipedia/ }).click();
  await page.getByText(/What should I search for on Wikipedia/).waitFor();
  await send("urban gardening");
  const links = page.getByRole("region", { name: /^Wikipedia/ }).first();
  await button("Search", links).waitFor();
  assert.equal(await cmd.inputValue(), "");
  assert.equal(await page.getByRole("group", { name: "Form view" }).count(), 0);
  await send("Add papers on the same topic");
  await page.getByRole("region", { name: /^Crossref/ }).waitFor();
  assert.equal(await page.locator("article").count(), 1);
  assert.equal(wiki, 0);
  await button("Search", links).click();
  await links.locator("a").first().waitFor({ timeout: 20000 });
  const select = links.getByRole("button", { name: /^Select / });
  await select.first().click();
  await select.nth(1).click();
  await shot("sources-dark");
  await button("Use in prompt", links).click();
  assert.match(await cmd.inputValue(), /Selected sources · Wikipedia/);
  assert.equal(calls, 0);
  await cmd.fill("");
  await button("Save 2 to table", links).click();
  await page.locator("article").nth(1).waitFor();
  await page.waitForTimeout(1100);
  await shot("sources-table");
  await page.reload();
  await guest();
  await page.locator("article").nth(1).waitFor();
  assert.equal(wiki, 1);
  assert.match(
    await page.locator("article").nth(1).innerText(),
    /Retrieved|Notes|Title/,
  );
  console.log("Selection, source prompt, table and reload passed");
  await tab();
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("button", { name: /Toggle theme/i })
    .first()
    .click();
  await send("Find papers about urban gardening and videos about composting");
  const terms = page.locator("article:visible input[type=search]");
  await terms.nth(1).waitFor();
  assert.deepEqual(await terms.evaluateAll((xs) => xs.map((x) => x.value)), [
    "urban gardening",
    "composting",
  ]);
  for (const region of await page.locator("article:visible section").all())
    assert.ok(
      await region.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
  await shot("sources-phone");
  await tab();
  await send("https://youtu.be/M7lc1UVf-VE");
  assert.equal(await page.locator("iframe").count(), 0);
  await button("Play video").click();
  await page
    .locator("iframe[src='https://www.youtube-nocookie.com/embed/M7lc1UVf-VE']")
    .waitFor();
  await button("Close video").click();
  await tab();
  await send("read https://example.org/article");
  await button("Read pages").waitFor();
  assert.equal(
    await page.getByLabel(/Public HTTPS pages/).inputValue(),
    "https://example.org/article",
  );
  await page.route("https://example.org/**", (r) => r.abort());
  await button("Read pages").click();
  await page.getByText(/block cross-site/).waitFor();
  await tab();
  await send("/rates");
  await button("EUR").click();
  await page.getByRole("region", { name: /Frankfurter/ }).waitFor();
  assert.equal(calls, 0);
  assert.deepEqual(errors, []);
  console.log(
    "Mobile mixed request, video, browser recovery, currency clarification passed",
  );
} catch (e) {
  console.log(errors, (await page.locator("body").innerText()).slice(-1200));
  await shot("context-error");
  throw e;
} finally {
  await browser.close();
}
