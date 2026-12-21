import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({
  colorScheme: "dark",
  viewport: { width: 1440, height: 950 },
});
page.setDefaultTimeout(20000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const click = (name) => page.getByRole("button", { name, exact: true }).click();
const ask = async (text) => {
  const c = page.getByLabel("Command", { exact: true });
  await c.fill(text);
  await c.press("Enter");
};
try {
  await page.route("**/api/generate", (route) => route.abort());
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:3210", {
    waitUntil: "networkidle",
    timeout: 90000,
  });
  await page.locator(".composer input[type=file]").setInputFiles({
    name: "stock.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Item,Stock\nPencils,3\nInk,0\nRulers,\nFolders,9"),
  });
  await page.getByRole("article", { name: "stock.csv" }).waitFor();
  await ask("How many are below the stock threshold?");
  await page
    .getByText(/2 below 5/)
    .first()
    .waitFor();
  await ask("Draft an order form for low stock");
  const next = page.waitForEvent("download");
  await click("Save draft order");
  const order = JSON.parse(await readFile(await (await next).path(), "utf8"));
  assert.equal(order.status, "draft");
  assert.equal(order.items.length, 2);
  await ask("clear filters");
  await ask("Turn this CSV into music");
  await page.getByText(/1 rests/).waitFor();
  await click("Audition");
  await page.getByText(/Playing 3 notes/).waitFor();
  await click("Stop sound");
  await ask("show kanban");
  const stage = page.getByLabel("Stage for Pencils");
  await stage.selectOption("Interview");
  await page.reload();
  assert.equal(await stage.inputValue(), "Interview");
  await click("Rows");
  await click("Link chart");
  await click("Wiring");
  await page.getByLabel("Group rows by").waitFor();
  await page.screenshot({ path: "../qa/evidence/inventory.png" });
  await ask("Make it lighter");
  assert.equal(
    await page
      .getByRole("article", { name: "Linked chart" })
      .getAttribute("data-theme"),
    "light",
  );
  assert.equal(
    await page
      .getByRole("article", { name: "stock.csv" })
      .getAttribute("data-theme"),
    "dark",
  );
  await click("Present");
  await click("Exit presentation");
  assert.deepEqual(errors, []);
  console.log(
    "Inventory, unknown stock, local order, sonification, Kanban, chart, theme, wiring and presentation OK",
  );
} catch (e) {
  console.log((await page.locator("body").innerText()).slice(-900));
  throw e;
} finally {
  await browser.close();
}
