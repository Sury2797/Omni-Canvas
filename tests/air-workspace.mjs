import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { defineComponent, createLibrary } from "@openuidev/react-lang";
import { z } from "zod";
import { Renderer } from "../components/Air.tsx";
import sharp from "sharp";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFileSync, mkdirSync } from "node:fs";
const dir = "../qa/air/";
mkdirSync(dir, { recursive: true });
const palette = JSON.parse(readFileSync("lib/Air.palette.json", "utf8"));
const base = process.env.BASE_URL || "http://127.0.0.1:3211";
const Fresh = defineComponent({
  name: "Sample",
  description: "Display note",
  props: z.object({ label: z.string() }),
  component: ({ props }) => React.createElement("button", null, props.label),
});
const library = createLibrary({ root: "Sample", components: [Fresh] });
const markup = renderToStaticMarkup(
  React.createElement(Renderer, {
    library,
    response: 'root = Sample("New entry")',
  }),
);
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({
  colorScheme: "light",
  viewport: { width: 1440, height: 940 },
});
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.setDefaultTimeout(18000);
const cmd = page.getByLabel("Command", { exact: true });
const click = (name) => page.getByRole("button", { name, exact: true }).click();
const ask = async (text) => {
  await cmd.fill(text);
  await cmd.press("Enter");
};
const shot = async (name) => {
  await page.waitForTimeout(300);
  await page.screenshot({ path: dir + name + ".png" });
};
const lum = (rgb) =>
  Array.from(rgb, (c) =>
    c / 255 <= 0.04045 ? c / 3294.6 : ((c / 255 + 0.055) / 1.055) ** 2.4,
  ).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) =>
  +((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(2);
const rgb = (h) => Buffer.from(h.slice(1), "hex");
try {
  await page.goto(base, { waitUntil: "networkidle", timeout: 90000 });
  await cmd.waitFor();
  console.log("Chrome", browser.version());
  await page.locator(".workspace").evaluate((e, html) => {
    const sample = document.createElement("div");
    sample.id = "sample";
    sample.style.cssText = "position:absolute;top:130px;left:20px";
    sample.innerHTML = html;
    e.appendChild(sample);
  }, markup);
  const button = page.locator("#sample [data-air-renderer] button");
  for (const theme of ["light", "dark"]) {
    const p = palette[theme];
    await page.keyboard.press("Tab");
    await button.focus();
    await page.waitForTimeout(300);
    const style = await button.evaluate((el) => {
      const s = getComputedStyle(el);
      return [
        s.color,
        s.outlineColor,
        s.outlineStyle,
        s.getPropertyValue("--surface").trim(),
      ];
    });
    assert.deepEqual(
      style,
      ["ink", "focus"]
        .map((k) => "rgb(" + Array.from(rgb(p[k])).join(", ") + ")")
        .concat("solid", p.surface),
    );
    const box = await cmd.boundingBox();
    const out = await sharp(await page.screenshot())
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const i =
      3 *
      (Math.floor(box.y + 14) * out.info.width +
        Math.floor(box.x + box.width - 25));
    const glass = out.data.subarray(i, i + 3);
    const ratios = Object.fromEntries(
      ["ink", "muted", "link", "focus", "controlEdge"].map((k) => [
        k,
        contrast(lum(glass), lum(rgb(p[k]))),
      ]),
    );
    for (const k of ["action", "actionHover", "actionPressed"])
      ratios[k] = contrast(lum(rgb(p.onAction)), lum(rgb(p[k])));
    console.log(theme, "prompt pixel", Array.from(glass), ratios);
    for (const [k, v] of Object.entries(ratios))
      assert.ok(v >= (["controlEdge", "focus"].includes(k) ? 3 : 4.5), k);
    await click("Toggle theme");
  }
  await page.locator("#sample").evaluate((el) => el.remove());
  await ask("Build a listening room");
  await page.getByLabel("Playback speed").selectOption("0.5");
  await click("Repeat track");
  await click("Play");
  await page.waitForFunction(
    () => document.querySelector("video")?.currentTime > 0.2,
  );
  const player = await page.locator("video").first().elementHandle();
  const initial = await player.evaluate((v) => {
    v.addEventListener("timeupdate", () => (v.dataset.advanced = "yes"));
    return v.currentSrc;
  });
  await page.locator(".composer input[type=file]").setInputFiles({
    name: "transect.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Species,Station,Count\n" +
        Array.from(
          { length: 160 },
          (_, i) =>
            ["Warbler", "Wren", "Ibis", "Sparrow", "Teal"][i % 5] +
            "," +
            ["Marsh", "Ridge", "Lake"][i % 3] +
            "," +
            ((i * 13) % 17),
        ).join("\n"),
    ),
  });
  const toast = page.locator(".air-toast");
  await toast.waitFor({ state: "attached" });
  await page.waitForFunction(() => {
    const a = document.querySelector(".air-toast")?.getBoundingClientRect();
    const b = document.querySelector(".pb-shell").getBoundingClientRect();
    return a && a.height > 15 && a.y >= 0 && a.bottom < b.top;
  });
  const search = page.getByLabel("Search rows");
  await search.fill("Quartz");
  await page.getByText("No rows match", { exact: true }).waitFor();
  await shot("empty-filter");
  await click("Undo");
  assert.equal(await search.inputValue(), "");
  await search.fill("Ridge");
  await click("Link chart");
  await click("Wiring");
  await page.getByLabel("Group rows by").waitFor();
  await page.locator(".wire").first().waitFor({ state: "attached" });
  await shot("light-wiring");
  const chart = page.getByRole("article", { name: "Linked chart" });
  const source = page.getByRole("article", { name: "transect.csv" });
  await click("Toggle theme");
  await shot("dark-wiring");
  await ask("Make it lighter");
  await page.waitForSelector('article[data-theme="light"]');
  assert.equal(await chart.getAttribute("data-theme"), "light");
  assert.equal(await source.getAttribute("data-theme"), "dark");
  await shot("mixed-wiring");
  const bar = chart.locator("i[style]").first();
  assert.match(
    await bar.evaluate((el) => getComputedStyle(el).backgroundImage),
    /gradient/,
  );
  assert.equal(await search.inputValue(), "Ridge");
  assert.ok(
    await player.evaluate(
      (v, t) =>
        v.isConnected &&
        !v.paused &&
        v.currentSrc === t &&
        v.dataset.advanced === "yes",
      initial,
    ),
  );
  await click("Present");
  await shot("present");
  await click("Exit presentation");
  console.log(
    "Filter, undo, linked chart, override, presentation, independent playback passed",
  );
  const data = await page.evaluate(async () => {
    const key = [],
      frame = [];
    const input = document.querySelector('textarea[aria-label="Command"]');
    const before = performance.memory?.usedJSHeapSize;
    input.addEventListener("input", () => {
      const start = performance.now();
      requestAnimationFrame(() => key.push(performance.now() - start));
    });
    let last = await new Promise(requestAnimationFrame);
    for (let i = 0; i < 90; i++) {
      if (i % 15 === 3)
        document.querySelector('[aria-label="Toggle theme"]').click();
      if (i % 5 === 0) {
        input.focus();
        document.execCommand("insertText", false, "a");
      }
      const now = await new Promise(requestAnimationFrame);
      frame.push(now - last);
      last = now;
    }
    const summary = (a) => ({
      n: a.length,
      p50: a.sort((a, b) => a - b)[Math.floor(a.length * 0.5)],
      p95: a[Math.floor(a.length * 0.95)],
      max: Math.max(...a),
    });
    return {
      frame: summary(frame),
      inputToAnimationCallback: summary(key),
      heapBytes: [before, performance.memory?.usedJSHeapSize],
    };
  });
  console.log("90 rAF intervals and six toggles", JSON.stringify(data));
  assert.ok(data.inputToAnimationCallback.n);
  await cmd.fill("");
  await page.reload({ waitUntil: "networkidle" });
  await chart.waitFor();
  assert.equal(await search.inputValue(), "Ridge");
  assert.equal(await chart.getAttribute("data-theme"), "light");
  await page.setViewportSize({ width: 768, height: 980 });
  await shot("tablet");
  const zoom = await browser.newPage({
    viewport: { width: 720, height: 450 },
    deviceScaleFactor: 2,
    colorScheme: "light",
  });
  await zoom.goto(base, { waitUntil: "networkidle" });
  await zoom.getByLabel("Command", { exact: true }).fill("An editable draft");
  await zoom.screenshot({ path: dir + "double-density.png" });
  await zoom.setViewportSize({ width: 390, height: 844 });
  await zoom.evaluate(() => {
    Object.defineProperty(visualViewport, "height", {
      value: 395,
      configurable: true,
    });
    visualViewport.dispatchEvent(new Event("resize"));
  });
  await zoom.waitForFunction(
    () =>
      document.querySelector(".workspace").getBoundingClientRect().height <=
      395,
  );
  const bounds = await zoom
    .getByLabel("Run command", { exact: true })
    .boundingBox();
  assert.ok(bounds.y + bounds.height <= 395);
  await zoom.screenshot({ path: dir + "keyboard-inset.png", scale: "css" });
  assert.deepEqual(errors, []);
  console.log(
    "Persisted source filter and scoped chart, tablet, 2x CSS layout and synthetic keyboard passed",
  );
} catch (error) {
  console.error((await page.locator("body").innerText()).slice(-500));
  await page.screenshot({ path: dir + "workspace-error.png" });
  throw error;
} finally {
  await browser.close();
}
