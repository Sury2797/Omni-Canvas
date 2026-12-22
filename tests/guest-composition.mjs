import { chromium } from "playwright";
import assert from "node:assert/strict";
const base = process.env.BASE_URL || "http://127.0.0.1:3281";
assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const colorScheme of ["light", "dark"]) {
    const p = await browser.newPage({
      colorScheme,
      viewport: { width: colorScheme === "dark" ? 375 : 1280, height: 820 },
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const guest = p.getByRole("button", { name: "Open free workspace" });
    let attempt = 0,
      reads = 0;
    await p.route("**/api/generate", async (r) => {
      const req = r.request();
      assert.equal(req.headers()["x-omni-guest"], "1");
      assert.equal(req.headers().authorization, undefined);
      if (req.method() === "GET") {
        if (attempt++ === 0)
          return colorScheme === "dark"
            ? r.abort()
            : r.fulfill({ status: 403 });
        return r.fulfill({ json: { models: ["Auto cloud"] } });
      }
      const content =
        'root = Sheet([topic,area,search])\ntopic = Field("Topic","text",false,"")\narea = Field("Region","text",false,"")\nsearch = Lookup("Articles","links","{topic} in {area}")';
      await r.fulfill({
        contentType: "text/event-stream",
        body:
          "data: " +
          JSON.stringify({ choices: [{ delta: { content } }] }) +
          "\n\ndata: [DONE]\n\n",
      });
    });
    p.on("request", (r) => {
      if (r.url().includes("wikipedia.org")) reads++;
    });
    const initial = await p.goto(base);
    const html = await initial.text();
    assert.ok(html.split("</main>")[0].includes(">Open free workspace</button>"));
    await guest.click();
    await p.getByLabel("Command", { exact: true }).waitFor({ timeout: 15000 });
    await p
      .getByText(/Local tools are ready/)
      .first()
      .waitFor();
    await p.screenshot({ path: "../qa/startup-" + colorScheme + ".png" });
    await p.reload();
    await p.locator(".gate-guest:enabled").waitFor();
    await guest.focus();
    await guest.press("Enter");
    const cmd = p.getByLabel("Command", { exact: true });
    await cmd.fill(
      "Build an interactive search tool with a topic and a region and a Wikipedia lookup.",
    );
    await cmd.press("Enter");
    const fields = p.locator("article input[data-statement]");
    const search = p
      .getByRole("button", { name: "Search", exact: true })
      .first();
    await fields.nth(0).fill("gardening");
    assert.ok(await search.isDisabled());
    await fields.nth(1).fill("London");
    const query = p.locator('article input[type="search"]').first();
    assert.equal(await query.inputValue(), "gardening in London");
    assert.equal(reads, 0);
    await search.click();
    await p.locator("article a").first().waitFor({ timeout: 22000 });
    assert.ok(reads > 0);
    await fields.nth(1).fill("Tokyo");
    assert.equal(await p.locator("article a").count(), 0);
    assert.equal(await query.inputValue(), "gardening in Tokyo");
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await p.screenshot({ path: "../qa/masked-" + colorScheme + ".png" });
    await p.waitForTimeout(900);
    await p.reload();
    await guest.click();
    await query.waitFor();
    assert.equal(await query.inputValue(), "gardening in Tokyo");
    assert.deepEqual(errors, []);
    console.log(
      colorScheme,
      "guest retry, keyboard entry, linked queries, no stale results, reload passed",
    );
    await p.close();
  }
} finally {
  await browser.close();
}
