// Real HTTP event stream, controlled synthetic model output. No external requests.
import { chromium } from "playwright";
import { createServer } from "node:http";
import { mkdirSync, existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import sharp from "sharp";
const base = process.env.BASE_URL || "http://127.0.0.1:3211";
const dir = process.env.AIR_EVIDENCE_DIR || "../qa/air/";
mkdirSync(dir, { recursive: true });
const palette = JSON.parse(readFileSync("lib/Air.palette.json"));
const browser = await chromium.launch({ channel: "chrome" });
const streams = [];
const server = createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", base);
  res.setHeader("Access-Control-Allow-Headers", "content-type");
  if (req.method === "OPTIONS") return res.end();
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  res.flushHeaders();
  streams.push(res);
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const send = (r, content) =>
  r.write(
    "data: " +
      JSON.stringify({
        id: "fixture",
        object: "chat.completion.chunk",
        choices: [{ index: 0, delta: { content } }],
      }) +
      "\n\n",
  );
const end = (r) => r.end("data: [DONE]\n\n");
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function next(index) {
  for (let j = 0; j < 150 && !streams[index]; j++) await wait(100);
  assert.ok(streams[index], "request " + index);
  return streams[index];
}
const errors = [];
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  colorScheme: "light",
});
page.setDefaultTimeout(20000);
page.on("pageerror", (e) => errors.push(e.message));
const button = (name) => page.getByRole("button", { name, exact: true });
const cmd = page.getByLabel("Command", { exact: true });
const ask = async (text) => {
  await cmd.fill(text);
  await cmd.press("Enter");
};
const toggle = () => button("Toggle theme").click();
const shot = async (name) => {
  await wait(260);
  const bounds = await page.locator(".top").evaluate((el) => {
    el.closest(".workspace").scrollLeft = 120;
    const r = el.getBoundingClientRect();
    return [r.x, r.right - innerWidth, el.closest(".workspace").scrollLeft];
  });
  assert.deepEqual(
    bounds,
    [0, 0, 0],
    "Workspace must stay anchored during " + name + " " + bounds,
  );
  await page.screenshot({ path: dir + name + ".png" });
};
const check = async (locator, theme) => {
  await locator.waitFor();
  const colors = await locator.evaluate((e) => {
    const s = getComputedStyle(e);
    return ["--ink", "--surface", "--focus", "--action", "--canvas"].map((k) =>
      s.getPropertyValue(k).trim().toLowerCase(),
    );
  });
  assert.deepEqual(
    colors,
    ["ink", "surface", "focus", "action", "canvas"].map((k) =>
      palette[theme][k].toLowerCase(),
    ),
  );
};
const phase = (state) =>
  page.locator('.air-orbit[data-phase="' + state + '"]').waitFor();
const frames = [];
const cdp = await page.context().newCDPSession(page);
cdp.on("Page.screencastFrame", async (e) => {
  frames.push([e.metadata.timestamp, Buffer.from(e.data, "base64")]);
  await cdp
    .send("Page.screencastFrameAck", { sessionId: e.sessionId })
    .catch(() => {});
});
async function record() {
  if (!process.env.AIR_VIDEO) return;
  await cdp.send("Page.startScreencast", {
    format: "jpeg",
    quality: 85,
    maxWidth: 1280,
    maxHeight: 800,
    everyNthFrame: 2,
  });
}
async function finish() {
  if (!process.env.AIR_VIDEO) return;
  await cdp.send("Page.stopScreencast");
  assert.ok(frames.length > 3);
  const result = spawnSync(
    "ffmpeg",
    [
      "-loglevel",
      "error",
      "-y",
      "-f",
      "image2pipe",
      "-framerate",
      "12",
      "-vcodec",
      "mjpeg",
      "-i",
      "-",
      "-an",
      "-pix_fmt",
      "yuv420p",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-movflags",
      "+faststart",
      dir + "stream-fixture.mp4",
    ],
    {
      input: Buffer.concat(
        frames.flatMap(([time, buf], i) =>
          Array(
            Math.max(
              0,
              Math.round(
                12 * ((frames[i + 1]?.[0] ?? time + 0.55) - frames[0][0]),
              ) - Math.round(12 * (time - frames[0][0])),
            ),
          ).fill(buf),
        ),
      ),
    },
  );
  assert.equal(result.status, 0, result.stderr?.toString());
  console.log("CDP recording", frames.length, "observed frames");
}
try {
  await page.addInitScript((url) => {
    const original = window.fetch;
    window.fetch = (input, opts) =>
      input === "/api/generate"
        ? opts?.method === "POST"
          ? original(url, opts)
          : Promise.resolve(Response.json({ models: ["SSE fixture"] }))
        : original(input, opts);
    window.shaderCount = 0;
    const create = WebGL2RenderingContext.prototype.createProgram;
    WebGL2RenderingContext.prototype.createProgram = function () {
      if (this.canvas.classList.contains("pb-wave")) window.shaderCount++;
      return create.call(this);
    };
  }, "http://127.0.0.1:" + server.address().port);
  await page.goto(base, { waitUntil: "networkidle", timeout: 90000 });
  await cmd.waitFor();
  assert.equal(await page.title(), "OmniCanvas");
  const icon = await page
    .locator('link[rel="icon"]')
    .last()
    .getAttribute("href");
  const apple = await page
    .locator('link[rel="apple-touch-icon"]')
    .getAttribute("href");
  for (const [src, size] of [
    [icon, 0],
    [apple, 180],
    ["/air-16.png", 16],
    ["/air-32.png", 32],
    ["/air-192.png", 192],
    ["/air-512.png", 512],
  ]) {
    const r = await page.request.get(base + src);
    assert.ok(r.ok());
    assert.match(
      r.headers()["content-type"],
      size ? /image\/png/ : /image\/svg/,
    );
    const meta = await sharp(await r.body()).metadata();
    if (size) assert.equal(meta.width, size);
    assert.equal(meta.width, meta.height);
  }
  console.log("Chrome", browser.version(), "icons", icon, apple);
  for (const theme of ["light", "dark"]) {
    await check(cmd, theme);
    assert.notEqual(
      await page
        .locator(".pb-shell > [role=presentation]")
        .evaluate((e) => getComputedStyle(e).boxShadow),
      "none",
      "Production glass elevation must resolve",
    );
    await shot(theme + "-home");
    await button("Browse tools").click();
    await page.getByLabel("Filter tools").fill("form");
    await shot(theme + "-library");
    await page.keyboard.press("Escape");
    await cmd.fill(
      "Compare the last two field surveys\nKeep the entries grouped by survey date\nHighlight missing measurements",
    );
    await shot(theme + "-multiline");
    await cmd.fill("/");
    assert.equal(await page.getByRole("listbox").count(),0);
    await cmd.fill("@");
    await page.getByRole("listbox").waitFor();
    await shot(theme + "-sources");
    await cmd.press("Escape");
    await cmd.fill("");
    await toggle();
  }
  if (existsSync(dir + "legacy-profile.json")) {
    const legacy = JSON.parse(
      readFileSync(dir + "legacy-profile.json", "utf8"),
    );
    legacy.origins[0].origin = base;
    const old = await browser.newPage({
      storageState: legacy,
      colorScheme: "dark",
    });
    await old.goto(base, { waitUntil: "networkidle", timeout: 90000 });
    assert.equal(
      await old.getByLabel("Subject").inputValue(),
      "Design workshop",
    );
    await old.close();
    console.log("Pre-migration v1 saved profile reopened");
  }
  await page.locator(".model-picker:visible").first().click();
  await button("SSE fixture").click();
  await record();
  const text = "Build a field survey for a kiln inspection";
  const field = page.getByLabel("Kiln reference");
  const body =
    'root = Sheet([ref,depth,count,total])\nref = Field("Kiln reference","text",true,"")\n';
  await ask(text);
  const r = await next(0);
  await phase("processing");
  for (let i = 0; i < body.length; i += 9) {
    send(r, body.slice(i, i + 9));
    await wait(56);
  }
  await phase("streaming");
  await check(field, "light");
  const referenceIcon = page.locator(
    '[data-field-id="ref"] svg[data-icon="hash"]',
  );
  await referenceIcon.waitFor();
  assert.ok(await referenceIcon.evaluate((el) => el.getBBox().width > 0));
  await field.fill("Cedar 27");
  await shot("light-stream");
  const handle = await field.elementHandle();
  const shaders = await page.evaluate(() => window.shaderCount);
  await toggle();
  await check(field, "dark");
  assert.ok(
    await field.evaluate((e) => e === document.activeElement),
    "theme toggle keeps editor focus",
  );
  send(r, 'depth = Field("Shelf depth","number",true,"")\n');
  await page.getByLabel("Shelf depth").fill("32");
  await page
    .locator('[data-field-id="depth"] svg[data-icon="ruler"]')
    .waitFor();
  await shot("dark-stream");
  assert.ok(
    await handle.evaluate((el) => el.isConnected && el.value === "Cedar 27"),
  );
  await toggle();
  await toggle();
  assert.equal(await page.evaluate(() => window.shaderCount), shaders);
  send(r, 'count = Field("Shelves","number",true,"")\n');
  await page.getByLabel("Shelves").fill("6");
  send(r, 'total = Formula("Total depth","depth * count")');
  end(r);
  const article = page.locator("article").first();
  await article.waitFor();
  await article.locator('.handle svg[data-icon="calculator"]').waitFor();
  await article
    .locator('[data-field-id="ref"] svg[data-icon="hash"]')
    .waitFor();
  await article
    .locator('[data-field-id="depth"] svg[data-icon="ruler"]')
    .waitFor();
  await page.getByText("192", { exact: true }).waitFor();
  await shot("dark-work");
  await toggle();
  await shot("light-work");
  await finish();
  const id = await article.getAttribute("data-id");
  assert.equal(streams.length, 1);
  await ask("Update this for a firing log");
  const edit = await next(1);
  send(
    edit,
    'root = Sheet([count,ref,depth,total])\ncount = Field("Shelves loaded","number",true,"")\n',
  );
  end(edit);
  await page.getByLabel("Shelves loaded").waitFor();
  assert.equal(await field.inputValue(), "Cedar 27");
  assert.equal(await article.getAttribute("data-id"), id);
  await ask("Edit this firing log");
  const bad = await next(2);
  send(bad, 'unknown = Execute("no")');
  end(bad);
  await button("Retry").waitFor();
  assert.match(await page.getByTestId("answer").innerText(),/last working version|unchanged|unsupported/i);
  assert.equal(await field.inputValue(), "Cedar 27");
  await shot("rejected-edit");
  await ask("Update this firing log");
  const stopped = await next(3);
  await button("Stop").click();
  await page.getByTestId("answer").getByText(/Stopped generation/).waitFor();
  send(stopped, 'ref = Field("Overwritten","text",true,"")');
  end(stopped);
  await wait(350);
  assert.equal(await field.inputValue(), "Cedar 27");
  assert.equal(await cmd.inputValue(), "Update this firing log");
  await shot("interrupted");
  await page.reload({ waitUntil: "networkidle" });
  await field.waitFor();
  await article
    .locator('[data-field-id="ref"] svg[data-icon="hash"]')
    .waitFor();
  assert.equal(await article.getAttribute("data-id"), id);
  assert.equal(await field.inputValue(), "Cedar 27");
  await check(field, "light");
  await shot("light-restored");
  await toggle();
  await shot("dark-restored");
  await ask("Make it lighter");
  await check(field, "light");
  await button("Tool options").hover();
  await check(page.getByRole("tooltip"), "light");
  await button("Tool options").click();
  await check(page.getByRole("dialog"), "light");
  await shot("override");
  await page.keyboard.press("Escape");
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(
    await page
      .locator('[data-field-id="ref"]')
      .evaluate((el) => getComputedStyle(el).animationName),
    "none",
  );
  await page.emulateMedia({ forcedColors: "active" });
  await page.keyboard.press("Control+k");
  assert.ok(await cmd.evaluate((el) => document.activeElement === el));
  await shot("forced-colors");
  assert.deepEqual(errors, []);
  console.log(
    "Passed SSE fixture, midstream switches, no extra fetch/shader creation, edit, rejection, Stop, late data, reload, override, portal and reduced motion",
  );
} catch (e) {
  console.error(errors, await page.locator("body").innerText());
  await shot("browser-error").catch(() => {});
  throw e;
} finally {
  server.closeAllConnections();
  server.close();
  await browser.close();
}
