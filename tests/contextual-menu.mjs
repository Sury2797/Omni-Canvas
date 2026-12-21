import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    colorScheme: "light",
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(18000);
  const b = (name) => p.getByRole("button", { name, exact: true });
  let fail = true;
  await p.route("**/api/generate", (route) => {
    assert.equal(route.request().method(), "GET");
    return route.fulfill(
      fail
        ? { status: 503, json: {} }
        : {
            json: {
              models: [
                "Auto cloud",
                "Gemini",
                "Groq",
                "local-research-model-with-a-very-long-name:7b",
              ],
              cloud: ["Gemini", "Groq"],
            },
          },
    );
  });
  await p.goto(process.env.BASE_URL || "http://127.0.0.1:3210", {
    timeout: 90000,
  });
  await p.locator(".workspace,.air-gate").first().waitFor({ timeout: 60000 });
  if (await p.locator(".air-gate").count())
    await b("Continue With Guest").click();
  const trigger = p.locator(".model-picker:visible").first(),
    panel = p.locator("#model-menu");
  const shot = (name) =>
    p.screenshot({ path: "../qa/air/choice-" + name + ".png" });
  const check = async (name) => {
    await p.waitForTimeout(380);
    const rect = await panel.boundingBox(),
      t = await trigger.boundingBox(),
      v = p.viewportSize();
    console.log(name, rect, t);
    await shot(name);
    assert(
      rect.x >= 0 &&
        rect.y >= 0 &&
        rect.x + rect.width <= v.width + 1 &&
        rect.y + rect.height <= v.height + 1,
    );
    assert(
      Math.min(
        Math.abs(rect.y + rect.height - t.y),
        Math.abs(rect.y - t.y - t.height),
      ) <= 10,
    );
    assert(await panel.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
  };
  await trigger.click();
  await b("Retry").waitFor();
  fail = false;
  await b("Retry").click();
  await b("Gemini").waitFor();
  await check("home");
  await b("Gemini").press("ArrowDown");
  assert(await b("Groq").evaluate((e) => document.activeElement === e));
  await p.keyboard.press("Enter");
  await panel.waitFor({ state: "hidden" });
  await p.waitForFunction(() =>
    document.activeElement?.matches(".model-picker"),
  );
  assert.match(await trigger.innerText(), /Groq/);
  await trigger.press("ArrowDown");
  await b("Local · on device").click();
  await p.waitForTimeout(400);
  await p.reload();
  await p.locator(".workspace,.air-gate").first().waitFor();
  if (await p.locator(".air-gate").count())
    await b("Continue With Guest").click();
  const cmd = p.getByLabel("Command", { exact: true });
  if (!/Local/.test(await trigger.innerText())) {
    await trigger.click();
    await b("Local · on device").click();
  }
  await cmd.fill("28/7");
  await cmd.press("Enter");
  await b("Edit numbers").click();
  await p.locator("article").waitFor();
  await trigger.click();
  await b("Gemini").waitFor();
  await check("tool");
  for (const [width, height] of [
    [375, 812],
    [320, 568],
    [844, 390],
  ]) {
    await p.setViewportSize({ width, height });
    await check(width);
  }
  await p.keyboard.press("Escape");
  await panel.waitFor({ state: "hidden" });
  await p.setViewportSize({ width: 1100, height: 680 });
  await p.waitForTimeout(350);
  await b("Toggle theme").click();
  await trigger.click();
  await b("Gemini").waitFor();
  await check("dark");
  await p.keyboard.press("Escape");
  await panel.waitFor({ state: "hidden" });
  const select = p.locator("article select").first();
  await select.click();
  await p.waitForTimeout(320);
  await shot("select");
  await p.keyboard.press("Home");
  await p.keyboard.press("Enter");
  assert.equal(await select.inputValue(), "+");
  await p.getByText("35", { exact: true }).first().waitFor();
  await select.selectOption("*");
  await p.getByText("196", { exact: true }).first().waitFor();
  await b("Tool options").click();
  await p.waitForTimeout(320);
  await shot("options");
  assert.deepEqual(errors, []);
  console.log("Model menu passed");
} finally {
  await browser.close();
}
