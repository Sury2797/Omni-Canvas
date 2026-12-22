import { chromium } from "playwright";
import assert from "node:assert/strict";
const base = process.env.BASE_URL;
const live = base === "https://omnicanvas-air.onrender.com";
if (!live) assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
const browser = await chromium.launch({ channel: "chrome" });
const p = await browser.newPage({ viewport: { width: 1280, height: 850 } });
const errors = [],
  actions = [];
p.setDefaultTimeout(30000);
p.on("pageerror", (e) => errors.push(e.name));
p.on("response", (r) => {
  if (/\/api\/(monid|generate)$/.test(r.url()))
    console.log(new URL(r.url()).pathname, r.status());
});
p.on("request", (r) => {
  if (r.url().endsWith("/api/monid")) actions.push(r.postDataJSON().action);
});
try {
  if (!live) {
    const tool = {
      provider: "demo",
      providerName: "Weather",
      endpoint: "/history",
      description: "Past weather",
      price: { currency: "USD", amount: 1, type: "PER_CALL" },
    };
    await p.route("**/api/monid", async (route) => {
      const request = route.request(),
        body = request.postDataJSON();
      assert.equal(request.headers()["x-omni-guest"], "1");
      assert.ok(request.headers()["x-omni-services"]);
      const json =
        body.action === "list"
          ? { configured: true, cap: 0, history: [] }
          : body.action === "discover"
            ? { tools: [tool] }
            : {
                quote: {
                  ...tool,
                  id: "sample",
                  block: "Above the server limit of $0 per call.",
                  inputSchema: { properties: { location: { type: "string" } } },
                },
              };
      await route.fulfill({ json });
    });
  }
  await p.goto(base, { timeout: 90000 });
  await p.getByRole("button", { name: "Open free workspace" }).click();
  const cmd = p.getByLabel("Command", { exact: true });
  await cmd.fill("Open Monid");
  await cmd.press("Enter");
  const field = p.getByPlaceholder("Find tools for public job listings");
  await field.fill("public remote software job listings");
  const discover = p.getByRole("button", {
    name: "Discover tools",
    exact: true,
  });
  await discover.click();
  const tool = p.getByRole("button", { name: /Inspect ·/ }).first();
  await tool.waitFor();
  await p.screenshot({
    path: "../qa/monid-" + (live ? "live" : "fixture") + ".png",
  });
  await tool.click();
  await p.getByRole("button", { name: "Back to tools" }).waitFor();
  const review = p.getByRole("button", { name: /Review request/ });
  if (!live) assert.ok(await review.isDisabled());
  console.log("Review disabled", await review.isDisabled(), "Actions", actions);
  await p.screenshot({
    path: "../qa/monid-inspect-" + (live ? "live" : "fixture") + ".png",
  });
  assert.ok(
    actions.includes("discover") &&
      actions.includes("inspect") &&
      !actions.includes("run"),
  );
  assert.deepEqual(errors, []);
  console.log("Monid discovery and inspection passed");
} catch (e) {
  console.log("Actions", actions, "errors", errors);
  console.log((await p.locator("body").innerText()).slice(-520));
  throw e;
} finally {
  await browser.close();
}
