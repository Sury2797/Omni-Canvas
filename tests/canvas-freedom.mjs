import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [1536, 390, 1440]) {
    const p = await browser.newPage({
      viewport: { width, height: width === 390 ? 844 : 675 },
    });
    p.setDefaultTimeout(8000);
    const btn = (name) => p.getByRole("button", { name, exact: true });
    const drag = async (selector, dy) => {
      const r = await p.locator(selector).first().boundingBox();
      assert.ok(r && r.height, selector);
      const x = r.x + Math.min(80, r.width / 2),
        y = r.y + r.height / 2;
      await p.mouse.move(x, y);
      await p.mouse.down();
      await p.mouse.move(x, y + dy, { steps: 10 });
      await p.mouse.up();
      await p.waitForTimeout(400);
    };
    try {
      await p.goto(process.env.BASE_URL, { timeout: 90000 });
      await btn("Open free workspace").click();
      const cmd = p.getByLabel("Command", { exact: true });
      if (width === 1440) {
        // Toggle while the board renderer is still loading.
        const click = (name) =>
          p.getByRole("button", { name, exact: true }).first().click();
        await p
          .locator(".composer input[type=file]")
          .setInputFiles({
            name: "routes.csv",
            mimeType: "text/csv",
            buffer: Buffer.from(
              "Zone,Station\nNorth,Lake\nEast,Grove\nNorth,Ridge\n",
            ),
          });
        await click("Toggle theme");
        await click("Link chart");
        await p.waitForTimeout(650);
        await click("Wiring");
        console.log(await p.locator(".binding").allInnerTexts());
        await p.locator(".binding button").first().click();
        await click("Present");
        const slide = () => p.locator(".slide-nav span").innerText();
        const a = await slide();
        await click("Next tool");
        const c = await slide();
        assert.notEqual(a, c);
        await p.keyboard.press("ArrowLeft");
        assert.equal(a, await slide());
        console.log(a, c, await slide());
        await click("Exit presentation");

        await p.reload();
        await p.getByRole("article", { name: "Linked chart" }).waitFor();
        continue;
      }
      await cmd.fill("Open Monid");
      await cmd.press("Enter");
      await btn("Discover tools").waitFor();
      await p.waitForTimeout(600);
      const plane = await p.locator(".plane").first().boundingBox();
      const card = () => p.locator("article").first().boundingBox();
      console.log(width, plane, await card());
      await drag(".grip", 64);
      const r = await card();
      console.log(r);
      assert.ok(r.y + r.height > plane.y + plane.height);
      await drag(".handle", -64);
      console.log(await card());
      assert.ok((await card()).y < plane.y);
      await btn("Canvas help").click();
      await p.getByText("Canvas guide", { exact: true }).waitFor();
      await p.keyboard.press("Escape");
      await btn("Wiring").click();
      await btn("Present").click();
      await p.keyboard.press("Escape");
      assert.equal(
        await p.evaluate(() => document.body.scrollWidth - innerWidth),
        0,
      );
    } finally {
      console.log((await p.locator("body").innerText()).slice(-450));
      await p.close();
    }
  }
} finally {
  await browser.close();
}
