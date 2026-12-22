import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 560 } });
  p.setDefaultTimeout(18000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const button = (name) => p.getByRole("button", { name, exact: true });
  const editor = p.getByLabel("Command", { exact: true });
  await p.route("**/api/generate", (r) => r.abort());
  await p.goto(process.argv[2] || "http://127.0.0.1:3210", { timeout: 120000 });
  await p.locator(".air-gate,.workspace").first().waitFor({ timeout: 60000 });
  if (await p.locator(".air-gate").count()) {
    await p.setViewportSize({ width: 375, height: 812 });
    await button("Sign in").click();
    assert.equal(await p.locator("form [aria-invalid=true]").count(), 2);
    await p.locator("#gate-email").fill("bad");
    await button("Sign in").click();
    assert(
      await p
        .locator("#gate-email")
        .evaluate((el) => el === document.activeElement),
    );
    await p.screenshot({ path: "../qa/air/access-validation.png" });
    await p.route("**/auth/v1/token**", (route) =>
      route.fulfill({ status: 429, json: { message: "Rate limited" } }),
    );
    await p.locator("#gate-email").fill("test@example.org");
    await p.locator("#gate-pass").fill("fixture");
    await button("Sign in").click();
    await p.getByText(/Too many attempts/).waitFor();
    await button("Open free workspace").click();
  }
  for (const text of ["2 + 0", "Let me change them"]) {
    await editor.fill(text);
    await editor.press("Enter");
    if(text==="2 + 0") await p.getByTestId("answer").waitFor();
  }
  await p.locator("article").first().waitFor();
  await editor.fill("draft");
  for (const [width, height] of [
    [1280, 560],
    [1440, 900],
    [820, 768],
    [844, 390],
    [375, 812],
    [320, 568],
  ]) {
    await p.setViewportSize({ width, height });
    if (width === 820) await button("Toggle theme").click();
    await p.waitForTimeout(450);
    const boxes = await p.evaluate(() =>
      [
        ".top",
        ".tabs",
        ".modes",
        ".rail",
        ".view-actions",
        "article",
        ".composer",
      ].map((s) => {
        const { x, y, width, height } = document
          .querySelector(s)
          .getBoundingClientRect();
        return [x, y, width, height].map(Math.round);
      }),
    );
    const [, , modes, left, right, card, prompt] = boxes;
    assert(modes[1] < card[1] && left[1] > card[1] && right[1] > card[1]);
    assert(
      card[0] >= 0 &&
        card[0] + card[2] <= width &&
        card[1] + card[3] <= prompt[1],
    );
    console.log(width, JSON.stringify(boxes));
    await p.screenshot({ path: "../qa/air/shell-" + width + ".png" });
    await button("Minimize prompt").click();
    await p.waitForTimeout(360);
    assert(!(await editor.isVisible()));
    const bubble = await button("Open prompt").boundingBox();
    const zoom = await p.locator(".view-actions").boundingBox();
    assert(width - bubble.x - bubble.width <= 20 && height - bubble.y - bubble.height <= 20, JSON.stringify(bubble));
    assert(zoom.x + zoom.width < bubble.x, "Chat must clear zoom controls");
    if (width === 1280 || width === 375)
      await p.screenshot({ path: "../qa/air/chat-" + width + ".png" });
    await button("Open prompt").click();
    await p.waitForTimeout(360);
    assert.equal(await editor.inputValue(), "draft");
    assert(await editor.evaluate((e) => e === document.activeElement));
  }
  await p.setViewportSize({ width: 1280, height: 620 });
  for (const name of ["Activity", "Saved exports"]) {
    await button(name).click();
    const panel = p.getByRole("dialog");
    await panel.waitFor();
    await p.waitForTimeout(300);
    assert(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await p.screenshot({ path: "../qa/air/blue-" + name.replace(" ", "-") + ".png" });
    await p.keyboard.press("Escape");
    await panel.waitFor({ state: "hidden" });
    assert(await button(name).evaluate(el => el === document.activeElement));
  }
  await button("New tab").click();
  await p.getByRole("tab").last().press("ArrowLeft");
  await button("Close Canvas 2").click();
  assert.equal(await p.getByRole("tab").count(), 1);
  await button("New tab").click();
  await p.getByRole("tab").last().press("Delete");
  await button("Remove Calculator").click();
  await button("Confirm remove").click();
  assert.equal(await p.locator("article").count(), 0);
  await button("Undo").first().click();
  await p.locator("article").waitFor();
  await button("Minimize prompt").click();
  await p.keyboard.press("Control+k");
  await editor.waitFor();
  assert.deepEqual(errors, []);
  console.log("Shell checks passed");
} finally {
  await browser.close();
}

