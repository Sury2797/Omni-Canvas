import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 900, height: 960 } });
  page.setDefaultTimeout(45000);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto((process.env.BASE_URL || "http://127.0.0.1:3210") + "/room");
  await click("Captions");
  await page.getByText(/No transcript loaded/).waitFor();
  const source =
    "1\n00:00:01,100 --> 00:00:03,200\nWelcome\n\n2\n00:00:06,500 --> 00:00:08,900\nPricing is €50\n\n3\n00:00:17,500 --> 00:00:18,250\nUpdated pricing\n";
  await page.getByLabel("Caption file").setInputFiles({
    name: "intro.srt",
    mimeType: "application/x-subrip",
    buffer: Buffer.from(source),
  });
  await page.getByLabel("Caption language").fill("English");
  await click("Add captions");
  await page.getByRole("button", { name: /Pricing is €50/ }).waitFor();
  const search = page.getByPlaceholder(/Search captions/);
  await search.fill("pricing");
  await page.getByText("Welcome").waitFor({ state: "hidden" });
  await page.getByText(/Updated pricing/).waitFor();
  await page.getByRole("button", { name: /Pricing is €50/ }).click();
  await page.waitForFunction(
    () => Math.abs(document.querySelector("video").currentTime - 6.5) < 0.05,
  );
  await search.fill("absent");
  await page.getByText(/No matches/).waitFor();
  for (const ext of ["SRT", "VTT"]) {
    const download = page.waitForEvent("download");
    await click(ext);
    const saved = await download;
    assert.ok(saved.suggestedFilename().endsWith("." + ext.toLowerCase()));
    const text = await readFile(await saved.path(), "utf8");
    if (ext === "VTT") assert.match(text, /^WEBVTT/);
    const cues = [
      ...text
        .replaceAll("\r", "")
        .matchAll(
          /(\d\d:\d\d:\d\d[.,]\d{3}) --> (\d\d:\d\d:\d\d[.,]\d{3})\n([^\n]+)/g,
        ),
    ];
    assert.deepEqual(
      cues.map((m) => m.slice(1).map((s) => s.replace(",", "."))),
      [
        ["00:00:01.100", "00:00:03.200", "Welcome"],
        ["00:00:06.500", "00:00:08.900", "Pricing is €50"],
        ["00:00:17.500", "00:00:18.250", "Updated pricing"],
      ],
    );
  }
  await page.reload();
  await click("Captions");
  await page.getByRole("button", { name: /Pricing is €50/ }).waitFor();
  await click("Study chapters");
  await page.getByText(/Chapter 1 of/).waitFor();
  await search.fill("pricing");
  await page
    .getByRole("region", { name: "Spoken timeline" })
    .getByRole("button", { name: /Pricing is/ })
    .click();
  await page.waitForFunction(
    () => Math.abs(document.querySelector("video").currentTime - 6.5) < 0.05,
  );
  await click("Next chapter");
  await page.getByText(/Chapter 2 of 2/).waitFor();
  await click("Mark reviewed");
  await page.reload();
  await click("Captions");
  await click("Study chapters");
  await page.getByText(/1 reviewed/).waitFor();
  await click("Check against captions");
  await page.getByText(/Chapter 2 of 2/).waitFor();
  assert.equal(await page.locator("blockquote").innerText(), "Updated pricing");
  await page.screenshot({ path: "../qa/evidence/lesson.png", fullPage: true });
  console.log(
    "Caption search, seek, reload and verified full SRT / VTT downloads passed",
  );
} finally {
  await browser.close();
}
