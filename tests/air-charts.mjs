import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
const base = process.env.BASE_URL || "http://127.0.0.1:3211";
const output = "../qa/air/";
mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({
  colorScheme: "light",
  viewport: { width: 1600, height: 980 },
});
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
try {
  await page.goto(base, { waitUntil: "networkidle", timeout: 90000 });
  assert.equal(await page.title(), "OmniCanvas");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const cmd = page.getByLabel("Command", { exact: true });
  await page.locator(".composer input[type=file]").setInputFiles({
    name: "routes.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Zone,Station\nNorth,Lake\nEast,Grove\nNorth,Ridge\n"),
  });
  const charts = page.getByRole("article", { name: "Linked chart" });
  await button("Link chart").click();
  await charts.first().waitFor();
  await button("Wiring").click();
  await button("Link chart").click();
  await charts.nth(1).waitFor();
  await button("Wiring").click();
  await charts.nth(1).getByLabel("Group rows by").selectOption("Station");
  await charts.first().getByText("Lake", { exact: true }).waitFor();
  const snapshot = () =>
    page.locator("article").evaluateAll((els) =>
      els.map((el) => ({
        id: el.dataset.id,
        theme: el.dataset.theme,
        values: [...el.querySelectorAll("input,select")].map((e) => e.value),
        bars: [...el.querySelectorAll("i[style]")].map((e) => [
          e.style.width,
          e.parentElement.nextElementSibling?.textContent,
        ]),
      })),
    );
  const before = await snapshot();
  assert.equal(before.length, 3);
  assert.equal(before[2].bars.length, 3);
  assert.ok(before.every((b) => b.theme === "light"));
  const selected = await page.locator("article.chosen").getAttribute("data-id");
  assert.equal(selected, before[2].id);
  await cmd.fill("Make it darker.");
  await cmd.press("Enter");
  await page
    .locator('article.chosen[data-theme="dark"]')
    .waitFor({ timeout: 8000 });
  assert.equal(
    await page.locator(".workspace").getAttribute("data-theme"),
    "light",
  );
  before[2].theme = "dark";
  assert.deepEqual(await snapshot(), before);
  assert.equal(await page.locator(".wire path").count(), 2);
  await page.waitForTimeout(900);
  await page.screenshot({ path: output + "chart-scope.png" });
  await page.reload({ waitUntil: "networkidle" });
  await charts.nth(1).getByLabel("Group rows by").waitFor();
  assert.deepEqual(await snapshot(), before);
  assert.deepEqual(errors, []);
  console.log(
    "Two linked charts synchronized. Only the selected chart switched to dark. IDs, values and theme survived reload.",
  );
} finally {
  await browser.close();
}
