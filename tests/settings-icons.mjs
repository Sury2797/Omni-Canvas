import {fixtureModel,selectFixture} from "./model-fixture.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";

const dir = "../qa/air-icons/";
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({
  reducedMotion: "reduce",
  colorScheme: "light",
});
const errors = [];
page.on("pageerror", (err) => errors.push(err.message));
page.on("request", (req) => {
  if (req.url().includes("iconify.")) errors.push(req.url());
});
const button = (name) => page.getByRole("button", { name, exact: true });
const drawer = page.getByRole("dialog", { name: "Settings" });
const shot = (name) => page.screenshot({ path: dir + name + ".png" });
async function fits() {
  const tooWide = await drawer.evaluate((el) =>
    [
      el,
      ...el.querySelectorAll(
        ".drawer-body,.settings-list,.preference-row,.settings-backups,.shortcut-grid,.settings-keys",
      ),
    ]
      .filter((e) => e.scrollWidth > e.clientWidth + 1)
      .map((e) => [e.className, e.scrollWidth, e.clientWidth]),
  );
  assert.deepEqual(tooWide, []);
}
try {
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:3210", {
    waitUntil: "networkidle",
    timeout: 120000,
  });
  if (await page.locator(".air-gate").count()) await button("Open free workspace").click();
  await button("Settings").click();
  await drawer.locator('svg[data-icon="palette"]').waitFor();
  await drawer.locator('svg[data-icon="user"]').waitFor();
  assert.ok(
    await drawer
      .locator("svg.air-icon")
      .evaluateAll((els) => els.every((el) => el.getBBox().width > 0)),
  );
  await fits();
  await shot("settings-light");
  await button("Dark").click();
  await drawer
    .locator('button[aria-pressed="true"]')
    .filter({ hasText: "Dark" })
    .waitFor();
  await shot("settings-dark");
  await button("Close menu").focus();
  await page.keyboard.press("Shift+Tab");
  assert.ok(
    await drawer
      .locator(".settings-keys summary")
      .evaluate((el) => el === document.activeElement),
  );
  await page.keyboard.press("Enter");
  await drawer.locator("kbd").first().waitFor();
  await page.keyboard.press("Shift+Tab");
  assert.ok(
    await button("Save restore point").evaluate(
      (el) =>
        el === document.activeElement &&
        parseFloat(getComputedStyle(el).outlineWidth) >= 2,
    ),
  );
  await fits();
  await shot("settings-keys");
  await button("Save restore point").click();
  await button("Restore tabs and layout").waitFor();
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: width === 768 ? 390 : 740 });
    await fits();
    await drawer.locator(".settings-keys summary").scrollIntoViewIfNeeded();
    await shot("settings-" + width);
  }
  await button("Remove restore point").click();
  await button("Confirm remove").click();
  await button("Save restore point").waitFor();
  await page.keyboard.press("Escape");
  await drawer.waitFor({ state: "hidden" });
  assert.equal(await button("Browse tools").count(),0);
  const command = page.getByLabel("Command", { exact: true });
  await page.keyboard.press("Control+k");
  assert.ok(
    await command.evaluate(
      (el) =>
        el === document.activeElement &&
        parseFloat(
          getComputedStyle(el.closest('[role="presentation"]')).outlineWidth,
        ) >= 2,
    ),
  );
  await fixtureModel(page);
  await selectFixture(page);
  await command.fill("Create a college admission form");
  await command.press("Enter");
  await page.getByRole("textbox", { name: /Full name/ }).waitFor();
  await page.locator('article svg[data-icon="user"]').first().waitFor();
  await page.locator('article svg[data-icon="mail"]').first().waitFor();
  const fitsCard = await button("Continue").evaluate(
    (e) =>
      e.getBoundingClientRect().bottom <=
      e.closest(".content").getBoundingClientRect().bottom,
  );
  assert.ok(fitsCard, "Continue should fit in the first form viewport");
  await shot("form");
  assert.deepEqual(errors, []);
  console.log(
    "Settings, local icons, themes, disclosure, widths, recovery, library and form passed.",
  );
} catch (err) {
  console.error(errors, await page.locator("body").innerText());
  await shot("settings-error");
  throw err;
} finally {
  await browser.close();
}
