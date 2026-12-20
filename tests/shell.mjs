import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ channel: "chrome" });
const url = process.env.BASE_URL || "http://127.0.0.1:3211";
const page = await browser.newPage({ colorScheme:"dark", viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const button = (name) => page.getByRole("button", { name, exact: true });
const command = page.getByLabel("Command", { exact: true });
const shot = async (name) => {
  await page.waitForTimeout(420);
  await page.screenshot({
    path: (process.env.AIR_EVIDENCE_DIR||"../qa/evidence/")+"redesign-" + name + ".png",
    timeout: 60000,
  });
};
const active = (loc) => loc.evaluate((el) => el === document.activeElement);
const theme = () => page.locator("main").getAttribute("data-theme");
page.setDefaultTimeout(30000);
try {
  await page.goto(url, { waitUntil: "networkidle", timeout: 90000 });
  if (await page.locator(".air-gate").count()) await button("Continue With Guest").click();
  await command.waitFor();
  await shot("home");
  assert.equal(await theme(), "dark");
  assert.equal(await button("Fit canvas").isVisible(), false);
  await button("Toggle theme").click();
  assert.equal(await theme(), "light");
  await shot("light");
  await button("Toggle theme").click();
  await button("Browse tools").click();
  const search = page.getByLabel("Filter tools");
  await page.waitForFunction(() =>
    document.activeElement?.classList.contains("drawer-search"),
  );
  await shot("library");
  await search.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  assert.equal(
    await page.evaluate(() => document.activeElement.value),
    "calculator",
  );
  await page.keyboard.press("Escape");
  await search.waitFor({ state: "hidden" });
  await page.keyboard.press("/");
  assert.equal(await search.count(),0);
  await button("Browse tools").click();
  await page.waitForFunction(() =>
    document.activeElement?.classList.contains("drawer-search"),
  );
  await page.keyboard.press("Control+k");
  assert.ok(await active(search));
  await search.fill("cal");
  await search.press("Enter");
  const card = page.getByRole("article");
  await card.waitFor();
  await shot("tool");
  const size = () => card.evaluate((el) => [el.style.width, el.style.height]);
  const initial = await size();
  await button("Settings").click();
  await page.waitForFunction(()=>document.activeElement?.closest(".drawer"));
  await page.keyboard.press("Delete");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Escape");
  assert.equal(await card.count(), 1);
  await page.waitForFunction(()=>document.activeElement?.getAttribute("aria-label")==="Settings");
  assert.ok(await active(button("Settings")));
  await page.keyboard.press("Delete");
  await button("Confirm remove").waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await card.count(), 1);
  await button("New tab").click();
  const second = page.getByRole("tab", { name: "Canvas 2" });
  await second.focus();
  await second.press("Home");
  assert.ok(await active(page.getByRole("tab", { name: "Canvas 1" })));
  await page.keyboard.press("ArrowRight");
  assert.equal(await second.getAttribute("aria-selected"), "true");
  await command.fill("35+7");
  await command.press("Enter");
  await button("Edit numbers").click();
  assert.equal(await card.getByLabel("First number").inputValue(), "35");
  await page.getByRole("tab", { name: "Canvas 1" }).click();
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [280, 653],
    [844, 390],
    [768, 1024],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width, height });
    await button("Fit canvas").click();
    await page.waitForTimeout(200);
    const misses = await page.evaluate(() =>
      Array.from(
        document.querySelectorAll(
          ".top button, .canvas-actions button, .omni-prompt button, .omni-prompt textarea, .handle button, .calc input, .calc select, .calc button",
        ),
      )
        .filter((el) => {
          const { width, height, x, y } = el.getBoundingClientRect();
          if (
            el.matches('[role="tab"][aria-selected=false]') &&
            el.closest('[role="tablist"]').scrollWidth >
              el.closest('[role="tablist"]').clientWidth
          )
            return false;
          return (
            !el.disabled &&
            width &&
            height &&
            getComputedStyle(el).visibility !== "hidden" &&
            !el.contains(
              document.elementFromPoint(x + width / 2, y + height / 2),
            )
          );
        })
        .map((el) => el.getAttribute("aria-label") || el.textContent),
    );
    console.log(width, misses);
    await shot("work-" + width);
    assert.deepEqual(await size(), initial, "Fit must not resize tools");
    if (misses.length) process.exitCode = 1;
  }
  assert.deepEqual(errors, []);
  console.log(
    "Theme, tool search, modal shortcuts, deletion confirmation, tab keys, contextual arithmetic and saved dimensions passed",
  );
} catch (error) {
  await shot("failure").catch((e) => console.error(e.message));
  console.error(errors);
  throw error;
} finally {
  await browser.close();
}
