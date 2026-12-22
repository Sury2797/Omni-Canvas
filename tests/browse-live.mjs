import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
const p = await browser.newPage({ viewport: { width: 1280, height: 596 } });
const btn = (name) => p.getByRole("button", { name, exact: true });
const cmd = p.getByLabel("Command", { exact: true });
const send = async (text) => {
  await cmd.fill(text);
  await cmd.press("Enter");
};
const errors = [];
const base = process.env.BASE_URL || "http://127.0.0.1:3271";
const dir = process.env.AIR_EVIDENCE_DIR || "../qa/";
const shot = (name) => p.screenshot({ path: dir + name + ".png" });
p.on("pageerror", (e) => errors.push(e.message));
p.on("response", (r) => {
  if (/browse|huggingface|speech\/|transcribe/.test(r.url()))
    console.log(r.status(), new URL(r.url()).pathname.slice(0, 83));
});
p.on("console", (m) => {
  if (m.type() === "error") console.log(m.text().slice(0, 160));
});
try {
  await p.goto(base, { timeout: 100000 });
  const guest = btn("Open free workspace");
  await guest.or(cmd).first().waitFor({ timeout: 60000 });
  if (await guest.isVisible()) {
    await shot("access-blue");
    await p.setViewportSize({ width: 375, height: 812 });
    await p.emulateMedia({ reducedMotion: "reduce" });
    await shot("access-phone");
    assert.equal(
      await p
        .locator(".gate-art")
        .evaluate((el) => el.getAnimations({ subtree: true }).length),
      0,
    );
    await btn("Open free workspace").click();
  }
  await p.setViewportSize({ width: 1280, height: 870 });
  await cmd.waitFor();
  if (!process.env.SKIP_BROWSE) {
    await send("browse https://www.iana.org/help/example-domains");
    await btn("Read pages").click();
    await p
      .getByText(/Example Domains ·/)
      .first()
      .waitFor();
    await shot("reader");
    await btn("Use in prompt").first().click();
    assert.match(await cmd.inputValue(), /Example Domain/);
    await cmd.fill("");
    await p.getByText("Follow a link", { exact: true }).first().click();
    await p
      .getByRole("button", { name: /iana.org\/domains$/ })
      .first()
      .click();
    await p.getByText(/2 snapshots saved/).waitFor();
    console.log("Real pages, follow link, prompt passed");
    await btn("New tab").click();
  }
  if (process.env.SPEECH_CLIP) {
    await send("Transcribe my video");
    const file = p.getByLabel("Audio or video file");
    await file.setInputFiles({
      name: "empty.wav",
      mimeType: "audio/wav",
      buffer: Buffer.from("invalid"),
    });
    await p.getByText(/No readable audio/).waitFor();
    await file.setInputFiles(process.env.SPEECH_CLIP);
    await btn("Stop transcription").click();
    await p.getByText("Stopped.", { exact: true }).first().waitFor();
    await file.setInputFiles(process.env.SPEECH_CLIP);
    await btn("SRT").waitFor({ timeout: 360000 });
    await p
      .locator("video:visible")
      .evaluate(
        (v) =>
          v.readyState >= 1 ||
          new Promise((resolve) => (v.onloadedmetadata = resolve)),
      );
    await shot("speech");
    assert.match(
      await p.locator("article:visible").first().innerText(),
      /library|notebook|morning/i,
    );
    const download = p.waitForEvent("download");
    await btn("SRT").click();
    assert.equal((await download).suggestedFilename(), "captions.srt");
    await btn("Use excerpt in prompt").click();
    assert.match(await cmd.inputValue(), /Transcript ·/);
    await cmd.fill("");
    await btn("Save transcript as note").click();
    await p.locator("article:visible").nth(1).waitFor();
    console.log(
      "Actual recording, cancellation, recognition, download, draft, note passed",
    );
  }
  if (process.env.ROOM_SPEECH === "1") {
    assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
    assert.ok(process.env.SPEECH_CLIP);
    await p.goto(base + "/room");
    await p.getByLabel("Import files").setInputFiles(process.env.SPEECH_CLIP);
    await btn("Captions").click();
    await btn("Transcribe track").waitFor();
    await btn("Pause").waitFor();
    await btn("Transcribe track").click();
    await btn("Play").waitFor({ timeout: 5000 });
    const search = p.getByPlaceholder(/Search captions/);
    await search.waitFor({ timeout: 360000 });
    await p.reload();
    await btn("Captions").click();
    await search.waitFor();
    await p.getByRole("button", { name: /library|notebook|morning/i }).first().waitFor();
    await shot("room-speech");
    console.log("Room transcription paused playback and captions survived reload");
  }
  assert.deepEqual(errors, []);
} finally {
  console.log(errors, (await p.locator("body").innerText()).slice(-800));
  await shot("end");
  await browser.close();
}
