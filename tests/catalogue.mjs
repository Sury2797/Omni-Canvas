import { chromium } from "playwright";
import { readFileSync, writeFileSync } from "node:fs";
const base = process.env.BASE_URL || "http://127.0.0.1:3211";
const effects = JSON.parse(
  readFileSync("lib/effects.ts", "utf8")
    .split("effects=")[1]
    .split(" as const")[0],
);
const browser = await chromium.launch({ channel: "chrome" });
const results =
  process.argv.length > 2
    ? JSON.parse(readFileSync((process.env.SMOKE_OUTPUT || "../qa/bits-smoke.json"), "utf8"))
    : {};
let page, errors;
try {
  let index = 0;
  for (const [id, kind] of Object.entries(effects)) {
    if (process.argv.length > 2 && !process.argv.slice(2).includes(id))
      continue;
    if (!page || index++ % 12 === 0) {
      await page?.close();
      page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
      page.setDefaultTimeout(30000);
      page.on("pageerror", (e) => errors?.push(e.message));
      page.on("request", (r) => {
        if (/^https?:/.test(r.url()) && !r.url().startsWith(base + "/"))
          errors?.push("External request " + new URL(r.url()).origin);
      });
      await page.goto(base, { timeout: 90000 });
    }
    errors = [];
    const cmd = page.getByLabel("Command", { exact: true });
    try {
      await cmd.fill("Use React Bits " + id + ' "Study plan"');
      await cmd.press("Enter");
      const el = page.locator(
        kind === "input"
          ? '[data-control="' + id + '"]'
          : '[data-treatment="' + id + '"] .treatment-inner',
      );
      if (["action", "deck", "typeface", "media"].includes(kind))
        await page
          .locator('[data-treatment="' + id + '"] [data-active=ready]')
          .waitFor();
      await el.waitFor();
      await el.hover({ trial: true });
      await el.hover();
      await page.waitForTimeout(120);
      const roi = await el.boundingBox();
      if (
        !roi ||
        roi.height < 1 ||
        roi.width < 1 ||
        !(await el.locator("*").count())
      )
        throw Error("empty bounds");
      if (kind !== "action" && kind !== "deck")
        await page.mouse.click(
          roi.x + roi.width * 0.47,
          roi.y + roi.height * 0.51,
        );
      if (id === "Masonry") await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Undo", exact: true }).click();
      if (await el.count())
        await page.getByRole("button", { name: "Undo", exact: true }).click();
      await el.waitFor({ state: "detached" });
      await page.waitForTimeout(50);
    } catch (e) {
      errors.push(e.message.slice(0, 115));
      await page.close();
      page = null;
    }
    results[id] = errors.length ? [...errors] : true;
    if (index % 10 === 0) console.log(id, index);
    if (errors.length) console.log(id, errors);
    writeFileSync((process.env.SMOKE_OUTPUT || "../qa/bits-smoke.json"), JSON.stringify(results, null, 2));
  }
  console.log(
    "Mount, pointer and unmount",
    Object.values(results).filter((x) => x === true).length,
    Object.keys(results).length,
  );
} finally {
  await browser.close();
}
