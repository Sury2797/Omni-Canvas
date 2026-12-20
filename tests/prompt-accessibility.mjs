import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 760 },
    hasTouch: true,
    isMobile: true,
  });
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  let openedFiles = 0;
  page.on("filechooser", () => openedFiles++);
  // Force the same fallback path as a device without WebGL2.
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      if (kind === "webgl2" && this.classList.contains("pb-wave")) return null;
      return getContext.call(this, kind, ...args);
    };
  });
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:3211", {
    waitUntil: "networkidle",
    timeout: 90000,
  });
  const command = page.getByLabel("Command", { exact: true });
  const wave = page.locator(".pb-wave");
  await command.waitFor();
  assert.equal(await wave.evaluate((el) => getComputedStyle(el).animationName), "prompt-bar-tide");
  await command.fill("@");
  await page.getByRole("option", { name: /Attach file/ }).waitFor();
  await command.press("Tab");
  assert.equal(openedFiles, 0);
  assert.equal(await command.inputValue(), "@");
  assert.equal(await page.locator(".pb-shell [role=listbox]").count(), 0);

  await command.fill("/");
  assert.equal(await page.getByRole("listbox").count(),0);
  await command.fill("@");
  const menu = page.getByRole("listbox", { name: "Sources" });
  await menu.waitFor();
  for (const [width, height] of [[390, 760], [844, 390], [320, 568]]) {
    await page.setViewportSize({ width, height });
    await command.press("Home");
    await command.press("End");
    await page.waitForFunction(([width, height]) => {
      if (innerWidth !== width || innerHeight !== height) return false;
      const active = document.activeElement?.getAttribute("aria-activedescendant");
      const option = active && document.getElementById(active);
      if (!option) return false;
      const menu = option.closest('[role="listbox"]').getBoundingClientRect();
      if (menu.top < 0 || menu.bottom > height || menu.left < 0 || menu.right > width) return false;
      const bounds = option.getBoundingClientRect();
      const x = bounds.left + bounds.width / 2;
      const y = bounds.top + bounds.height / 2;
      return option.contains(document.elementFromPoint(x, y));
    }, [width, height], { timeout: 2000 });
    const rect = await menu.boundingBox();
    assert.ok(rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= width && rect.y + rect.height <= height);
    assert.ok(await menu.evaluate((el) => el.scrollWidth <= el.clientWidth));
  }
  await command.press("Escape");
  assert.equal(await menu.count(), 0);
  assert.equal(await command.inputValue(), "@");
  assert.equal(await command.evaluate((el) => document.activeElement === el), true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(await wave.evaluate((el) => getComputedStyle(el).animationName), "none");
  assert.deepEqual(errors, []);
  console.log("Prompt menu placement, focus, Tab, Escape and WebGL fallback checks passed");
} finally {
  await browser.close();
}
