import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    colorScheme: "dark",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("requestfailed", (r) =>
    console.log(
      "Request failed",
      new URL(r.url()).host,
      r.failure()?.errorText,
    ),
  );
  const url = process.env.BASE_URL || "http://127.0.0.1:3262";
  await page.goto(url, { timeout: 90000 });
  await page.getByText("Open free workspace", { exact: true }).click();
  const cmd = page.getByLabel("Command", { exact: true });
  const run = async (text, name) => {
    await cmd.fill(text);
    await cmd.press("Enter");
    const section = page
      .getByRole("region", { name: new RegExp("^" + name) })
      .first();
    await section
      .getByRole("button", { name: "Search", exact: true })
      .click({ timeout: 15000 });
    await section
      .getByRole("button", { name: "Stop", exact: true })
      .waitFor({ state: "hidden" });
    console.log(name, (await section.innerText()).slice(0, 180));
    assert.ok((await section.locator("a").count()) > 0, name);
    assert.ok(
      await section.evaluate((el) => el.scrollWidth <= el.clientWidth + 2),
    );
    return section;
  };
  const movies = await run("Find videos about space", "Internet Archive");
  const frame = page.waitForResponse((r) =>
    r.url().startsWith("https://archive.org/embed/"),
  );
  await movies.getByText("Play video").first().click();
  assert.ok((await frame).ok());
  await movies.getByText("Close video").click();
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.emulateMedia({ colorScheme: "light" });
  const links = await run("/links Saturn", "Wikipedia");
  await links.getByText("Refresh", { exact: true }).click();
  await links.getByText("Refresh", { exact: true }).waitFor();
  await links.getByRole("checkbox").check();
  await page.waitForTimeout(900);
  await page.reload();
  await page.getByText("Open free workspace", { exact: true }).click();
  await page
    .getByRole("region", { name: /^Wikipedia/ })
    .first()
    .getByText("Search", { exact: true })
    .waitFor({ timeout: 12000 });
  const restored = page.getByRole("region", { name: /^Wikipedia/ }).first();
  await page.route(
    "https://en.wikipedia.org/**",
    (r) =>
      r.fulfill({
        status: 503,
        headers: { "access-control-allow-origin": "*" },
      }),
    { times: 1 },
  );
  await restored.getByText("Search", { exact: true }).click();
  await restored.getByText(/didn’t respond/).waitFor();
  await page.route(
    "https://en.wikipedia.org/**",
    async (r) => {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      await r.abort();
    },
    { times: 1 },
  );
  await restored.getByText("Search", { exact: true }).click();
  await restored.getByText("Stop", { exact: true }).click();
  await restored.getByText(/Stopped/).waitFor();
  await restored.getByText("Search", { exact: true }).click();
  await restored.locator("a").first().waitFor();
  assert.deepEqual(errors, []);
  console.log("Video embed, links, refresh and restore passed.");
} finally {
  await browser.close();
}
