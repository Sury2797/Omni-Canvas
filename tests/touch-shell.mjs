import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  });
  const origin = process.env.BASE_URL || "http://127.0.0.1:3211";
  await page.goto(origin, { waitUntil: "networkidle", timeout: 90000 });
  const editor = page.getByLabel("Command", { exact: true });
  await editor.waitFor();
  for (const [width, height] of [
    [280, 653],
    [320, 568],
    [360, 800],
    [390, 844],
    [430, 932],
    [640, 855],
    [768, 1024],
    [1024, 768],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(250);
    const covered = await page.evaluate(() =>
      Array.from(document.querySelectorAll("button, textarea"))
        .filter((el) => {
          const { width, height, x, y } = el.getBoundingClientRect();
          if (
            !width ||
            !height ||
            el.disabled ||
            getComputedStyle(el).visibility === "hidden"
          )
            return false;
          const target = document.elementFromPoint(
            x + width / 2,
            y + height / 2,
          );
          return !target || !el.contains(target);
        })
        .map((el) => el.getAttribute("aria-label") || el.textContent),
    );
    console.log(width, covered);
    if (width <= 390 || covered.length)
      await page.screenshot({ path: "../qa/evidence/touch-" + width + ".png" });
    if (covered.length) process.exitCode = 1;
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await editor.fill("6*7");
  await page.getByRole("button", { name: "Run command", exact: true }).tap();
  assert.match(await page.getByTestId("answer").innerText(), /42/);
  await page.screenshot({ path: "../qa/evidence/touch-answer.png" });
} finally {
  await browser.close();
}
