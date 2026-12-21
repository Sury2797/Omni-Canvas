import { chromium } from "playwright";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "omni-video-"));
mkdirSync("../qa/evidence", { recursive: true });
const files = ["testsrc2", "smptebars"].map((name, i) => {
  const path = join(dir, i + ".mp4");
  const r = spawnSync(
    "ffmpeg",
    [
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      name + "=size=320x180:rate=15",
      "-t",
      "12",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-threads",
      "2",
      path,
    ],
    { stdio: "inherit" },
  );
  assert.equal(r.status, 0);
  return path;
});
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1080, height: 950 },
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.route("**/api/generate", (route) => route.abort());
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:3211", {
    waitUntil: "networkidle",
  });
  const c = page.getByLabel("Command", { exact: true });
  await c.fill("Open a dual video comparison player");
  await c.press("Enter");
  const clip = (n) => page.getByLabel("Video " + n, { exact: true });
  await clip("A").setInputFiles(files[0]);
  await clip("B").setInputFiles(files[1]);
  await page.getByLabel("B offset in seconds").fill("14");
  await page.getByText(/No shared time/).waitFor();
  await page.getByLabel("B offset in seconds").fill("2");
  await click("Play both");
  await page.waitForFunction(
    () =>
      document.querySelector('video[aria-label="Preview A"]').currentTime > 0.4,
  );
  await click("Pause both");
  const videos = page.locator("video[aria-label^=Preview]");
  await videos.nth(1).evaluate((v) => (v.currentTime += 1));
  await page.getByText("Out of sync", { exact: true }).waitFor();
  await click("Resync");
  const [a, b] = await videos.evaluateAll((vs) => vs.map((v) => v.currentTime));
  assert.ok(Math.abs(b - a - 2) < 0.12);
  await page.screenshot({ path: "../qa/evidence/compare.png" });
  await page.reload({ waitUntil: "networkidle" });
  await page.getByText("0.mp4", { exact: true }).waitFor();
  assert.equal(await page.getByLabel("B offset in seconds").inputValue(), "2");
  assert.ok(
    await videos.evaluateAll(
      (vs) => vs.length === 2 && vs.every((v) => v.paused && v.muted),
    ),
  );
  await click("Clear pair");
  await page.getByText("0.mp4", { exact: true }).waitFor({ state: "hidden" });
  await page.reload({ waitUntil: "networkidle" });
  await clip("A").waitFor({ state: "attached" });
  assert.equal(await page.getByText("0.mp4", { exact: true }).count(), 0);
  console.log(
    "Two local streams, offset, drift, resync and muted restore passed",
  );
} finally {
  await browser.close();
}
