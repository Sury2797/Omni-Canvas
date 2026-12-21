import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ colorScheme:"dark", viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.setDefaultTimeout(15000);
const cmd = page.getByLabel("Command", { exact: true });
const shot = (name) =>
  page.screenshot({ path: (process.env.AIR_EVIDENCE_DIR||"../qa/evidence/") + name + ".png" });
try {
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:3211", {
    waitUntil: "networkidle",
    timeout: 90000,
  });
  await cmd.waitFor();
  await shot("omni-dark");
  await page.keyboard.press("Control+k");
  assert.ok(await cmd.evaluate((e) => document.activeElement === e));
  await cmd.fill("/cal");
  assert.equal(await page.getByRole("listbox").count(),0);
  await cmd.fill("28/7");
  await cmd.press("Enter");
  await page.getByRole("button",{name:"Edit numbers"}).click();
  await page.locator("article").waitFor();
  await cmd.fill("Read @");
  await page
    .getByRole("option", { name: /Select on canvas/ })
    .first()
    .click();
  assert.equal(await cmd.inputValue(), "Read ");
  await cmd.fill("Hello");
  await cmd.press("Shift+Enter");
  await cmd.press("A");
  assert.ok((await cmd.inputValue()).includes("\n"));
  await cmd.fill("");
  await page.getByRole("button", { name: "New tab", exact: true }).click();
  await page
    .getByRole("button", { name: /Toggle theme/i })
    .first()
    .click();
  await shot("omni-light");
  for (const width of [
    320, 360, 390, 600, 768, 1024, 1280, 1440, 1920, 2560, 3440,
  ]) {
    await page.setViewportSize({ width, height: width < 700 ? 775 : 900 });
    const rect = await cmd.boundingBox();
    assert.ok(rect.x >= 0 && rect.x + rect.width <= width && rect.height >= 20);
    if (width === 390) await shot("omni-phone");
  }
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.getByRole("button", { name: "Add files and sources" }).click();
  const [files] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("option", { name: /Attach file/ }).click(),
  ]);
  await files.setFiles({
    name: "sample.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Local attachment"),
  });
  await page.getByText("Imported sample.txt").waitFor();
  await page.getByRole("article", { name: "sample.txt" }).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Prompt Bar shortcuts, selection, multiline input, 11 widths and local file import passed",
  );
} finally {
  console.log(errors);
  await browser.close();
}
