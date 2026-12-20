import { chromium } from "playwright";
import assert from "node:assert/strict";
const origin = process.env.BASE_URL || "http://127.0.0.1:3210";
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
const listen = (p) => {
  p.setDefaultTimeout(25000);
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
};
listen(page);
const button = (name, p = page) => p.getByRole("button", { name, exact: true });
const ask = async (text) => {
  const c = page.getByLabel("Command", { exact: true });
  await c.fill(text);
  await c.press("Enter");
};
try {
  await page.goto(origin, { timeout: 90000 });
  await ask("Make a job application form");
  await page.getByLabel("Full name").fill("Owner draft");
  await button("Share").click();
  await button("Create form link").click();
  const link = await page.getByLabel("Form link", { exact: true }).inputValue();
  const guest = await browser.newPage({
    viewport: { width: 380, height: 810 },
  });
  listen(guest);
  await guest.goto(link);
  await guest.getByLabel("Full name").fill("Applicant");
  await guest.getByLabel("Email").fill("person@example.com");
  await guest.getByLabel("Role").fill("Android");
  await button("Review", guest).click();
  await guest.getByText(/Check CV/).waitFor();
  await guest.locator('input[type=file][aria-invalid=true]:focus').waitFor();
  assert.match(
    await guest.locator('input[type=file]').evaluate((input) =>
      document.getElementById(input.getAttribute("aria-describedby"))?.textContent,
    ),
    /Check CV/,
  );
  await guest
    .locator("[type=file]")
    .setInputFiles({
      name: "sample.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Kotlin"),
    });
  await guest.getByRole("checkbox").check();
  assert.equal(await guest.locator('[aria-invalid=true]').count(), 0);
  await guest.screenshot({ path: "../qa/evidence/guest.png" });
  assert.equal(
    await guest.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await button("Review", guest).click();
  await guest.locator("h3:focus").waitFor();
  await button("Submit response", guest).click();
  await guest.getByText("Response saved").waitFor();
  await button("Revoke link").click();
  await button("Create form link").waitFor();
  await guest.reload();
  await guest.getByText(/been revoked/).waitFor();
  await button("Preview").click();
  assert.equal(await page.getByLabel("Full name").inputValue(), "Owner draft");
  await button("Responses").click();
  await page.getByText(/1 responses?/).waitFor();
  await page.locator("summary").click();
  await page.getByText(/Applicant/).waitFor();
  console.log("Guest, required CV, private response, revocation and draft OK");
  await button("New tab").click();
  let delta =
    'root = Sheet([hours, rate, total])\nhours = Field("Hours", "number", true, "")\nrate = Field("Rate", "number", true, "")\ntotal = Formula("Pay", "hours * rate")';
  let delay = 0;
  await page.route("**/api/generate", async (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: { models: ["Fixture"] } });
    const data = {
      id: "1",
      object: "chat.completion.chunk",
      choices: [{ index: 0, delta: { content: delta } }],
    };
    if (delay) await new Promise((r) => setTimeout(r, delay));
    await route
      .fulfill({
        contentType: "text/event-stream",
        body: "data: " + JSON.stringify(data) + "\n\ndata: [DONE]\n\n",
      })
      .catch(() => {});
  });
  await button("Local").click();
  await button("Fixture").click();
  await ask("Build an hourly pay estimator");
  await page.getByLabel("Hours").fill("4");
  await page.getByRole("spinbutton", { name: "Rate *" }).fill("15");
  await page.getByText("60", { exact: true }).waitFor();
  delta = 'total = Formula("Weekly pay", "hours * rate * 5")';
  await ask("Change this to weekly pay");
  await page.getByText("300", { exact: true }).waitFor();
  await page.getByRole("article", { name: "Weekly pay calculator" }).waitFor();
  assert.equal(await page.getByLabel("Hours").inputValue(), "4");
  delay = 1200;
  await ask("Edit this to round down");
  await button("Stop").waitFor();
  await page.getByLabel("Hours").fill("6");
  await page.getByText(/tool changed while/).waitFor();
  await ask("Change this again");
  await button("Stop").click();
  await button("Fixture").click();
  await button("Local · on device").click();
  await page.reload();
  await page.getByText("450", { exact: true }).waitFor();
  await page.screenshot({ path: "../qa/evidence/formula.png" });
  assert.deepEqual(errors, []);
  console.log(
    "Fixture generation, named edit, stale guard, stop, model switch and reload OK",
  );
} catch (e) {
  console.error((await page.locator("body").innerText()).slice(-950));
  throw e;
} finally {
  await browser.close();
}
