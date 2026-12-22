import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 790 },
    reducedMotion: "reduce",
  });
  p.setDefaultTimeout(17000);
  const button = (name) => p.getByRole("button", { name, exact: true });
  let posts = 0;
  await p.route("**/api/generate", (r) => {
    if (r.request().method() === "GET")
      return r.fulfill({
        json: { models: ["Auto cloud", "Gemini"], cloud: ["Gemini"] },
      });
    posts++;
    return r.fulfill({
      status: 503,
      json: { error: "Temporarily unavailable" },
    });
  });
  await p.goto(process.env.BASE_URL);
  await button("Open free workspace").click();
  const trigger = p.locator(".model-picker:visible").first();
  await trigger.click();
  await button("Gemini").click();
  const command = p.getByLabel("Command", { exact: true });
  await command.fill("Create an editable weekly packing planner");
  await command.press("Enter");
  const choose = button("Choose model");
  await choose.click();
  const dialog = p.locator("#model-menu");
  await dialog.waitFor();
  const a = await choose.boundingBox(),
    d = await dialog.boundingBox();
  assert(
    Math.min(Math.abs(a.y - d.y - d.height), Math.abs(a.y + a.height - d.y)) <=
      10,
  );
  await button("Local · on device").click();
  await dialog.waitFor({ state: "hidden" });
  assert.equal(posts, 1);
  assert.match(await trigger.innerText(), /Local/);
  console.log("Guest retry picker anchored, no automatic resubmission");
} finally {
  await browser.close();
}
