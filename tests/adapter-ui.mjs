import { fixtureModel, selectFixture } from "./model-fixture.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const base = process.env.BASE_URL || "http://127.0.0.1:3211";
const browser = await chromium.launch({ channel: "chrome" }),
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.setDefaultTimeout(16000);
page.on("pageerror", (e) => errors.push(e.message));
const ask = async (text) => {
  const c = page.getByLabel("Command", { exact: true });
  await c.fill(text);
  await c.press("Enter");
};
const button = (name) => page.getByRole("button", { name, exact: true });
const shot = (name) =>
  page.screenshot({ path: "../qa/evidence/" + name + ".png" });
try {
  await page.goto(base, { waitUntil: "networkidle", timeout: 90000 });
  const model = await fixtureModel(page);
  await selectFixture(page);
  model.output =
    'root = Sheet([name,email])\nname = Field("Full name","text",true,"")\nemail = Field("Email","email",true,"")';
  await ask("Make a contact form");
  await page.getByLabel("Full name").first().fill("Owner draft");
  model.output =
    'root = Sheet([name,email,shift])\nshift = Field("Shift","choice",true,"Day|Night","","JellyRadio")';
  await ask('Add radio buttons "Shift" "Day" "Night"');
  await page
    .locator("[data-control=JellyRadio]")
    .getByText("Night", { exact: true })
    .first()
    .click();
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(
    await page.getByLabel("Full name").first().inputValue(),
    "Owner draft",
  );
  await shot("added-control");
  await button("Fields").click();
  const select = page.locator("select[aria-label^='Control ']").last();
  assert.equal(await select.inputValue(), "JellyRadio");
  await select.selectOption("RubberSegment");
  await button("Preview").click();
  await page.locator("[data-control=RubberSegment]").waitFor();
  await page.getByLabel("Email").first().fill("test@example.org");
  await button("Review").click();
  await page.getByText("Shift · Night", { exact: true }).waitFor();
  await button("New tab").click();
  model.output = 'root = Sheet([h])\nh = TextBlock("Field notes","TiltedCard")';
  await ask('Use React Bits TiltedCard "Field notes"');
  assert.equal(await button("Share").count(), 0);
  const text = page.getByLabel("Text", { exact: true });
  await text.fill("Expedition");
  await text.press("Enter");
  await page
    .getByRole("combobox", { name: "Style", exact: true })
    .selectOption("HoloCard");
  await page.locator("[data-treatment=HoloCard]").waitFor();
  const picker = page.locator(".picture-tool input");
  const data = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 100;
    c.height = 100;
    const g = c.getContext("2d");
    g.fillStyle = "#71e7ce";
    g.fillRect(0, 0, 100, 100);
    return c.toDataURL();
  });
  await picker.setInputFiles({
    name: "local.png",
    mimeType: "image/png",
    buffer: Buffer.from(data.split(",")[1], "base64"),
  });
  await button("Clear 1").waitFor();
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await text.inputValue(), "Expedition");
  await page
    .getByRole("combobox", { name: "Style", exact: true })
    .selectOption("TiltedCard");
  await page.locator("[data-treatment=TiltedCard]").waitFor();
  await button("Clear 1").click();
  await page.getByText("Using title artwork").waitFor();
  await page.waitForTimeout(580);
  await shot("tilt-local");
  await button("New tab").click();
  model.output =
    'root = Sheet([h])\nh = TextBlock("Press notes","SpecularButton")';
  await ask('Use React Bits SpecularButton "Press notes"');
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    button("Download text").click(),
  ]);
  const stream = await download.createReadStream();
  let body = "";
  for await (const chunk of stream) body += chunk;
  assert.equal(body, "Press notes");
  assert.deepEqual(errors, []);
  console.log(
    "Field style and value, edited text, local photo persistence across style and reload, removal and verified text download",
  );
} catch (e) {
  console.log(errors, await page.locator("body").innerText());
  await shot("adapter-error");
  throw e;
} finally {
  await browser.close();
}
