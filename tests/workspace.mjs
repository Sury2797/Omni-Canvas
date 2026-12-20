import { chromium } from "playwright";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const errors = [],
    requests = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e);
  });
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 360));
  });
  page.setDefaultTimeout(5000);
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:3210", {
    waitUntil: "networkidle",
    timeout: 90000,
  });
  const command = page.getByRole("textbox", { name: "Command", exact: true });
  const ask = async (text) => {
    await command.fill(text);
    await command.press("Enter");
  };
  const output=process.env.AIR_EVIDENCE_DIR||"../qa/evidence/";
  const shot = (name) =>
    page.screenshot({ path: output + name + ".png" });
  await shot("start");
  await command.waitFor();
  page.on("request", (r) => requests.push(r.url()));
  const times = [];
  for (const [input, result] of [
    ["what is 11 minus 3?", "8"],
    ["2 + 0", "2"],
  ]) {
    const t = performance.now();
    await ask(input);
    await page
      .getByTestId("answer")
      .getByText(result, { exact: true })
      .first()
      .waitFor();
    times.push(Math.round(performance.now() - t));
    assert.equal(await page.locator("article").count(), 0);
  }
  assert.deepEqual(requests, []);
  await ask("Why is it still 2?");
  await page.getByText(/adding zero/i).waitFor();
  await ask("Let me change them");
  const first = page.getByRole("textbox", { name: "First number" });
  await first.fill("39");
  await page.getByLabel("Second number").fill("4");
  await page.getByText("43", { exact: true }).waitFor();
  const card = page.locator("article").first(),
    id = await card.getAttribute("data-id");
  assert.ok(id);
  const rect = await card.boundingBox();
  await page.mouse.move(rect.x + 80, rect.y + 22);
  await page.mouse.down();
  await page.mouse.move(rect.x + 160, rect.y + 62, { steps: 6 });
  await page.mouse.up();
  const moved = await card.boundingBox();
  assert.ok(moved.x - rect.x > 70);
  await shot("calculator");
  await page.getByRole("button", { name: "New tab", exact: true }).click();
  await ask("9 × 7");
  await ask("Make those numbers editable");
  assert.equal(await first.inputValue(), "9");
  await page.getByText("63", { exact: true }).waitFor();
  await command.fill("keep this draft");
  await page.getByRole("tab", { name: "Canvas 1" }).click();
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await first.inputValue(), "39");
  assert.equal(await card.getAttribute("data-id"), id);
  assert.ok(Math.abs((await card.boundingBox()).x - moved.x) < 2);
  await page.getByRole("tab", { name: "Canvas 2" }).click();
  assert.equal(await command.inputValue(), "keep this draft");
  await page.setViewportSize({ width: 360, height: 780 });
  await page.getByRole("button", { name: "Fit canvas" }).click();
  await shot("phone");
  assert.deepEqual(errors, []);
  const evidence = {
    times,
    arithmeticNetwork: 0,
    id,
    moved,
    restored: true,
    otherDraft: true,
    errors,
  };
  console.log(evidence);
  writeFileSync(
    output+"workspace.json",
    JSON.stringify(evidence, null, 2),
  );
} finally {
  await browser.close();
}
