import { chromium } from "playwright";
import assert from "node:assert/strict";
const base = process.env.BASE_URL || "http://127.0.0.1:3211";
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const name of ["RubberSegment", "JellyRadio", "GlideSelect"]) {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base, { waitUntil: "networkidle", timeout: 90000 });
    page.setDefaultTimeout(25000);
    const cmd = page.getByLabel("Command", { exact: true });
    await cmd.fill("Use React Bits " + name + ' "Priority"');
    await cmd.press("Enter");
    const control = page.locator("[data-control=" + name + "]");
    await control.waitFor();
    const shot = () =>
      page.screenshot({ path: "../qa/evidence/" + name + ".png" });
    try {
      if (name === "GlideSelect")
        await control.locator("button").first().click();
      await page.getByText("High", { exact: true }).first().click();
      await page.waitForTimeout(550);
      await shot();
      await page.reload({ waitUntil: "networkidle" });
      await page.getByRole("button", { name: "Review", exact: true }).click();
      await page.locator("p").filter({hasText: /^Priority · High$/}).waitFor();
      assert.deepEqual(errors, []);
      console.log(name, "selected and restored");
    } catch (e) {
      await shot();
      console.error(name, e.message);
      process.exitCode = 1;
    }
    await page.close();
  }
} finally {
  await browser.close();
}
