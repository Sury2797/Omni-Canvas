import { chromium } from "playwright";
import assert from "node:assert/strict";

const url = process.env.BASE_URL ?? "http://127.0.0.1:3262";
assert.ok(
  /^http:\/\/127\.0\.0\.1:\d+$/.test(url) ||
    url === "https://omnicanvas-air.onrender.com",
);
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1150, height: 790 },
  });
  const errors = [];
  let count = 0,
    delayed = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*.js*", async (route) => {
    if (count) {
      delayed++;
      await new Promise((resolve) => setTimeout(resolve, 2400));
    }
    await route.continue();
  });
  // Split the preview from completion so the lazy renderer is still loading on DONE.
  await page.addInitScript(() => {
    const send = window.fetch;
    window.fetch = async (input, options) => {
      if (!String(input).endsWith("/api/generate")) return send(input, options);
      if (options?.method !== "POST")
        return Response.json({
          models: ["Auto cloud", "Gemini"],
          cloud: ["Gemini"],
        });
      console.info("fixture generation");
      const code =
        'root = Sheet([a,b,c])\na = Field("Crates","number",true,"")\nb = Field("Count","number",true,"")\nc = Formula("Total","a*b")';
      const encoder = new TextEncoder();
      return new Response(
        new ReadableStream({
          async start(controller) {
            controller.enqueue(
              encoder.encode(
                'data: {"omniRoute":"Gemini"}\n\ndata: ' +
                  JSON.stringify({ choices: [{ delta: { content: code } }] }) +
                  "\n\n",
              ),
            );
            await new Promise((resolve) => setTimeout(resolve, 650));
            controller.enqueue(encoder.encode("data: [DONE]\n\n"));
            controller.close();
          },
        }),
        {
          headers: {
            "X-Omni-Stream": "cloud",
            "Content-Type": "text/event-stream",
          },
        },
      );
    };
  });
  page.on("console", (m) => {
    if (m.text() === "fixture generation") count++;
  });
  await page.goto(url, { timeout: 90000 });
  await page.getByText("Open free workspace", { exact: true }).click();
  const cmd = page.getByLabel("Command", { exact: true });
  await cmd.fill(
    "Create a crate calculator with two inputs for crates and item count per crate and compute total items.",
  );
  await cmd.press("Enter");
  const tool = page.locator("article[data-id]").first();
  const numbers = tool.locator("input[type=number]");
  await numbers.first().fill("9", { timeout: 16000 });
  await numbers.nth(1).fill("4");
  await tool.getByText("36", { exact: true }).first().waitFor();
  assert.equal(count, 1);
  assert.ok(delayed > 0);
  assert.deepEqual(errors, []);
  console.log(
    "First streamed canvas survived delayed JavaScript loading.",
    delayed,
    "script requests delayed.",
  );
} finally {
  await browser.close();
}
