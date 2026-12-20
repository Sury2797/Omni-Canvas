import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const base = process.env.BASE_URL || "http://127.0.0.1:3211";
  const p = await browser.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(base, { timeout: 90000 });
  const b = (name) => p.getByRole("button", { name, exact: true });
  await b("Local").click();
  await b("Auto cloud").waitFor();
  await p.screenshot({ path: "../qa/air/beta-routing.png" });
  await b("Auto cloud").click();
  let count = 0;
  await p.route("**/api/generate", async (route) => {
    count++;
    assert.equal(route.request().postDataJSON().model, "Auto cloud");
    const events = [
      { omniRoute: "Gemini" },
      { choices: [{ delta: { content: "root = Sh" } }] },
      { omniRoute: "Groq" },
      {
        choices: [
          {
            delta: {
              content:
                'root = Sheet([height])\\nheight = Field("Shelf height","number",true,"")'.replace(
                  "\\n",
                  "\n",
                ),
            },
          },
        ],
      },
    ];
    await route.fulfill({
      headers: {
        "Content-Type": "text/event-stream",
        "X-Omni-Stream": "cloud",
      },
      body:
        events.map((e) => "data: " + JSON.stringify(e) + "\n\n").join("") +
        "data: [DONE]\n\n",
    });
  });
  const cmd = p.getByLabel("Command", { exact: true });
  await cmd.fill("Build a shelf measurement form");
  await cmd.press("Enter");
  await p.getByText("Shelf height", { exact: false }).first().waitFor();
  await b("Toggle theme").click();
  await p.waitForTimeout(800);
  await p.reload();
  await p.getByText("Shelf height", { exact: false }).first().waitFor();
  assert.equal(count, 1);
  assert.deepEqual(errors, []);
  console.log(
    "Chrome Auto cloud selection, fixture fallback, theme and reload passed",
  );
} finally {
  await browser.close();
}
