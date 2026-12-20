import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
const origin = process.env.BASE_URL || "http://127.0.0.1:3211";
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
const out = "../qa/private/demo";
mkdirSync(out, { recursive: true });
mkdirSync("../release", { recursive: true });
let frame = 0;
const filters = [];
const browser = await chromium.launch({ channel: "chrome" });
try {
  const host = await browser.newPage({
    viewport: { width: 1100, height: 840 },
  });
  const open = async (url) => {
    const p = await browser.newPage({ viewport: { width: 380, height: 840 } });
    await p.goto(url);
    return p;
  };
  let peer = await open("about:blank");
  await peer.setContent(
    '<body style="background:#11192b;color:#92b6ff;font:22px Arial;display:grid;place-items:center">Guest view</body>',
  );
  const click = (p, name) =>
    p.getByRole("button", { name, exact: typeof name === "string" }).click();
  const hold = async (seconds, title) => {
    console.log(frame / 4, title);
    filters.push(
      "drawtext=fontfile='C\\:/Windows/Fonts/arial.ttf':text='" +
        title +
        "':fontsize=30:fontcolor=white:x=36:y=26:enable='gte(t," +
        frame / 4 +
        ")*lt(t," +
        (frame / 4 + seconds) +
        ")'",
    );
    for (let i = 0; i < seconds * 4; i++) {
      const start = Date.now();
      await Promise.all(
        [host, peer].map(async (p, j) => {
          assert.equal(
            await p
              .locator('canvas[aria-label*="QR"],input[aria-label$=" link"]')
              .count(),
            0,
          );
          const b = await p.screenshot({ type: "jpeg", quality: 92 });
          writeFileSync(
            out + "/" + j + "-" + String(frame).padStart(4, "0") + ".jpg",
            b,
          );
        }),
      );
      frame++;
      await new Promise((r) =>
        setTimeout(r, Math.max(0, 250 - Date.now() + start)),
      );
    }
  };
  await host.goto(origin, { waitUntil: "networkidle", timeout: 90000 });
  const command = host.getByLabel("Command", { exact: true });
  await command.fill("Build a listening room with private song requests");
  await hold(4, "Create a listening room on the canvas.");
  await command.press("Enter");
  await host.getByRole("button", { name: "Play", exact: true }).waitFor();
  await hold(4, "Three original tracks are ready to play.");
  await click(host, "Share");
  const grant = async (scope) => {
    await click(host, "Create " + scope + " link");
    return open(
      await host.getByLabel(scope + " link", { exact: true }).inputValue(),
    );
  };
  const guest = await grant("guest");
  const remote = await grant("remote");
  await click(host, "Queue");
  peer = guest;
  await guest.getByLabel("Song title").fill("Tidal Stair");
  await hold(5, "A guest requests Tidal Stair from a separate browser.");
  await click(guest, "Send request");
  await guest.getByText(/Request sent/).waitFor();
  await click(host, /^Requests/);
  await host.getByLabel("Match to library").scrollIntoViewIfNeeded();
  await hold(4, "The host reviews the match before it enters the queue.");
  await click(host, "Approve");
  await host.getByLabel("Cooldown in seconds").fill("30");
  await click(host, "Test button");
  await hold(3, "Preview a 30-second limit on repeat requests.");
  await click(host, "Apply cooldown");
  await guest.getByRole("button", { name: /Wait \d+s/ }).waitFor();
  await hold(5, "Apply the rule. The guest sees the countdown immediately.");
  await click(host, "Queue");
  await click(host, "Repeat track");
  await click(host, "Play");
  const position = () => host.locator("video").evaluate((v) => v.currentTime);
  await host.waitForFunction(
    () => document.querySelector("video")?.currentTime > 0,
  );
  await hold(5, "Start Crossing Glass. The guest can follow along.");
  const player = await host.locator("video").elementHandle();
  await command.fill("2 + 0");
  await hold(3, "Ask a quick question while the room is playing.");
  await command.press("Enter");
  await host
    .getByTestId("answer")
    .getByText("2", { exact: true })
    .first()
    .waitFor();
  await hold(5, "The answer stays inline. Playback continues.");
  // The 20-second clip can loop during capture. Require the same active player and a moving clock.
  const after = await position();
  await host.waitForFunction(
    ({ player, after }) =>
      player.isConnected && !player.paused && player.currentTime !== after,
    { player, after },
    { timeout: 5000 },
  );
  peer = remote;
  await remote.getByText("Crossing Glass").waitFor();
  await hold(5, "A separate remote can skip tracks without seeing requests.");
  await click(remote, "Next");
  await remote.getByText("Tidal Stair").waitFor();
  await hold(6, "One tap advances the host to the approved song.");
  await click(host, "Share");
  await click(host, "Revoke remote");
  await remote.getByText(/revoked/).waitFor();
  await click(host, "Queue");
  await hold(5, "Revoke the remote. The host keeps control.");
  peer = guest;
  await guest.reload();
  await guest.getByText("Tidal Stair").first().waitFor();
  await hold(5, "The guest can still rejoin and see what is playing.");
  await click(host, "Share");
  await click(host, "Revoke guest");
  await guest.getByText(/revoked/).waitFor();
} finally {
  await browser.close();
}
const filter =
  "[0:v][1:v]hstack=inputs=2,pad=1480:960:0:80:color=0x101516," +
  filters.join(",") +
  ",drawtext=fontfile='C\\:/Windows/Fonts/arial.ttf':text='OmniCanvas     /     LOCAL DEMO     /     SAMPLE TRACKS     /     EDITED FOR TIME     /     SILENT':fontcolor=0xA3EFCD:fontsize=16:x=36:y=932,fps=24,format=yuv420p";
writeFileSync(out + "/filter.txt", filter);
const run = spawnSync(
  "ffmpeg",
  [
    "-loglevel",
    "error",
    "-y",
    ...[0, 1].flatMap((j) => [
      "-framerate",
      "4",
      "-i",
      out + "/" + j + "-%04d.jpg",
    ]),
    "-filter_complex",
    filter,
    "-frames:v",
    String(frame * 6),
    "-c:v",
    "libx264",
    "-threads",
    "3",
    "-preset",
    "veryfast",
    "-crf",
    "16",
    "-movflags",
    "+faststart",
    "../release/OMNI-demo.mp4",
  ],
  { stdio: "inherit" },
);
assert.equal(run.status, 0);
