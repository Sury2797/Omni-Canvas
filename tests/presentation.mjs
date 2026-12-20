import { chromium } from "playwright";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
const browser = await chromium.launch({ channel: "chrome" });
const base = process.env.BASE_URL || "http://127.0.0.1:3211";
try {
  const page = await browser.newPage({
    reducedMotion: "reduce",
    viewport: { width: 1280, height: 820 },
  });
  await page.goto(base, { waitUntil: "networkidle", timeout: 90000 });
  const cmd = page.getByLabel("Command", { exact: true });
  await cmd.fill('Use React Bits ShinyText "Study schedule"');
  await cmd.press("Enter");
  const heading = page.locator('[data-treatment="ShinyText"]');
  await heading.waitFor();
  await page.waitForTimeout(550);
  assert.equal(await heading.locator(".treatment-inner").count(), 0);
  assert.equal(await heading.textContent(), "Study schedule");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await heading.locator(".treatment-inner").waitFor();
  await page.emulateMedia({ forcedColors: "active" });
  await heading.locator(".treatment-inner").waitFor({ state: "detached" });
  assert.equal(await heading.textContent(), "Study schedule");
  await page.emulateMedia({ forcedColors: "none", reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await heading.waitFor({ state: "detached" });
  await cmd.fill('Use React Bits RubberSegment "Study priority"');
  await cmd.press("Enter");
  const el = page.locator('[data-control="RubberSegment"]');
  await el.waitFor();
  await page.waitForTimeout(600);
  const report = await el.evaluate(async (root) => {
    const buttons = ["Low", "High"].map((label) =>
      Array.from(root.querySelectorAll("button")).find(
        (b) => b.textContent.trim() === label,
      ),
    );
    if (buttons.some((x) => !x)) throw Error("Missing choice");
    const samples = [];
    const frame = () =>
      new Promise((resolve) => requestAnimationFrame(resolve));
    for (let i = 0; i < 30; i++) {
      await frame();
      const start = performance.now();
      buttons[i % 2].click();
      await frame();
      samples.push(performance.now() - start);
    }
    samples.sort((a, b) => a - b);
    return {
      method:
        "30 programmatic alternating choices to next animation frame, reduced motion",
      samples,
      p95: samples[28],
    };
  });
  writeFileSync(
    "../qa/bits-performance.json",
    JSON.stringify({ chrome: browser.version(), ...report }, null, 2),
  );
  console.log(
    "Reduced motion, forced colors and motion restore passed. Choice p95 ms",
    report.p95,
  );
} finally {
  await browser.close();
}
