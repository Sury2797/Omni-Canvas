import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({
  viewport: { width: 1440, height: 990 },
  reducedMotion: "reduce",
});
const errors = [];
page.setDefaultTimeout(20000);
page.on("pageerror", (e) => {
  errors.push(e.message);
  console.error(e);
});
page.on("console", (e) => {
  if (e.type() === "error") console.error(e.text().slice(0, 280));
});
const ask = async (text) => {
  const input = page.getByLabel("Command", { exact: true });
  await input.fill(text);
  await input.press("Enter");
};
const click = (name) => page.getByRole("button", { name, exact: true }).click();
const download = async (name) => {
  const wait = page.waitForEvent("download");
  await click(name);
  return readFile(await (await wait).path());
};
const shot = (name) =>
  page.screenshot({ path: "../qa/evidence/" + name + ".png" });
try {
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:3210", {
    timeout: 90000,
  });
  await ask("work with JSON");
  await page
    .getByLabel("JSON source")
    .fill('{"code":"0021","amount":14,"data":{"approved":false},"other":null}');
  await click("Inspect");
  await page.getByText("3 editable scalar fields", { exact: false }).waitFor();
  await click("Hide details");
  await page.getByText(/editable scalar fields/).waitFor({ state: "hidden" });
  await click("Which view?");
  await page.getByTestId("answer").waitFor();
  await click("Make editable form");
  await page.getByLabel("amount", { exact: true }).fill("33");
  await page.getByLabel("data / approved").selectOption("true");
  assert.deepEqual(JSON.parse((await download("Download JSON")).toString()), {
    code: "0021",
    amount: 33,
    data: { approved: true },
    other: null,
  });
  console.log(
    "OpenUI state, actions, query, mutation, JSON typed round-trip OK",
  );
  await click("New tab");
  await ask("make a thumbnail studio");
  await page.getByLabel("Title layer").fill("Thinking in orbits");
  await page
    .getByLabel("Image layer")
    .setInputFiles("../qa/evidence/start.png");
  await page.getByText(/Original stored/).waitFor();
  await page.getByLabel(/Contrast ·/).press("ArrowLeft");
  const file = await download("Export PNG");
  assert.equal(file.readUInt32BE(16), 1280);
  assert.equal(file.readUInt32BE(20), 720);
  await shot("studio");
  await page.reload();
  await click("Original");
  await click("Reset image");
  console.log("Image, edit, dimensions and restored layer OK");
  await click("New tab");
  await ask("solar system simulation");
  await click("Play");
  const canvas = page.getByLabel(/Selected orbit/);
  const first = await canvas.evaluate((c) => c.toDataURL());
  await page.waitForFunction(
    (a) =>
      document
        .querySelector('canvas[aria-label^="Selected orbit"]')
        .toDataURL() !== a,
    first,
  );
  await click("Pause");
  await shot("orbits");
  await click("Free fall");
  await page.getByText(/Landing/).waitFor();
  await click("Toggle theme");
  await page.setViewportSize({ width: 375, height: 812 });
  await click("Fit canvas");
  await shot("fall");
  await click("New tab");
  await ask("compare my files");
  const input = page.getByLabel("Select resources");
  const fileData = (name, text) => ({
    name,
    mimeType: "text/plain",
    buffer: Buffer.from(text),
  });
  await input.setInputFiles([
    fileData("one.txt", "red"),
    fileData("two.txt", "red"),
    fileData("one.txt", "blue"),
    fileData(".env", "hidden"),
  ]);
  await page.getByText(/Identical to 2/).waitFor();
  const checks = page.getByRole("checkbox");
  assert.equal(await checks.nth(3).isDisabled(), true);
  await checks.first().check();
  await checks.nth(2).check();
  assert.equal(
    (await download("Download ZIP")).subarray(0, 2).toString(),
    "PK",
  );
  await click("Compare paragraphs");
  await page.getByRole("article", { name: "Document changes" }).waitFor();
  console.log(
    "Simulation motion, phone, duplicates, exclusion, archive and diff OK",
  );
  assert.deepEqual(errors, []);
} catch (e) {
  console.log((await page.locator("body").innerText()).slice(-900));
  await shot("tool-error");
  throw e;
} finally {
  await browser.close();
}
