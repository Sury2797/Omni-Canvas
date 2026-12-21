import { chromium } from "playwright";
import assert from "node:assert/strict";
const origin = process.env.BASE_URL;
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  const btn = (name) => page.getByRole("button", { name, exact: true });
  const guest = btn("Continue With Guest");
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(origin);
  await guest.click();
  await btn("Auto cloud").waitFor();
  let attempts = 0;
  await page.route("**/api/generate", (r) => {
    if (r.request().method() !== "POST") return r.continue();
    attempts++;
    if (attempts === 1)
      return r.fulfill({ status: 429, headers: { "Retry-After": "1" } });
    const content =
      'root = Sheet([reply])\nreply = TextBlock("The thread passes through the heddle.")';
    return r.fulfill({
      contentType: "text/event-stream",
      body:
        "data: " +
        JSON.stringify({ choices: [{ delta: { content } }] }) +
        "\n\ndata: [DONE]\n\n",
    });
  });
  const command = page.getByLabel("Command", { exact: true });
  await command.fill("What goes through a heddle?");
  await command.press("Enter");
  await page
    .getByText("The thread passes through the heddle.")
    .waitFor({ timeout: 6000 });
  assert.equal(attempts, 2);
  await btn("Auto cloud").click();
  await btn("Local · on device").click();
  await btn("Local").waitFor();
  await page.reload();
  await guest.click();
  await page.locator(".workspace").waitFor();
  assert.equal(
    await btn("Local").count(),
    1,
    "guest's Local choice must survive reload",
  );
  assert.deepEqual(errors, []);
  console.log("Guest retained Local across reload");
} finally {
  await browser.close();
}
