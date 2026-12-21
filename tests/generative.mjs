import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
const base = process.env.BASE_URL || "http://127.0.0.1:3211";
assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
const path = "../qa/generative/";
mkdirSync(path, { recursive: true });
const live = process.env.OMNI_LIVE_FREE === "1";
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({
  colorScheme: "dark",
  viewport: { width: 1366, height: 820 },
});
page.setDefaultTimeout(18000);
const errors = [],
  requests = [];
page.on("pageerror", (e) => errors.push(e.message));
const cmd = page.getByLabel("Command", { exact: true });
const btn = (name) => page.getByRole("button", { name, exact: true });
const answer = page.getByTestId("answer");
const card = page.getByRole("article").first();
const shot = async (name) => {
  await page.waitForTimeout(400);
  await page.screenshot({
    path: path + (live ? "live-" : "test-") + name + ".png",
  });
};
const ask = async (text) => {
  await cmd.fill(text);
  await cmd.press("Enter");
};
const finish = async () => {
  await page.waitForFunction(
    () =>
      !document.querySelector(".stream") &&
      !!document.querySelector("article,[data-testid=answer]"),
    null,
    { timeout: 135000 },
  );
  await page.waitForTimeout(420);
  console.log((await page.locator("main").innerText()).slice(0, 480));
};
const pace =
  'root = Sheet([h,d,t,pace,speed])\nh = TextBlock("Running pace")\nd = Field("Distance (km)","number",true,"")\nt = Field("Time (minutes)","number",true,"")\npace = Formula("Pace (min/km)","t/d")\nspeed = Formula("Speed (km/h)","60/pace")';
let response =
  'root = Sheet([q])\nq = Ask("What do you want to measure?", "Running pace|Training volume")';
page.on("request", (r) => {
  if (r.url().endsWith("/api/generate") && r.method() === "POST")
    requests.push(r.postDataJSON());
});
if (!live)
  await page.route("**/api/generate", async (r) => {
    if (r.request().method() === "GET")
      return r.fulfill({ json: { models: ["Auto cloud"], cloud: ["Gemini"] } });
    const body =
      "data: " +
      JSON.stringify({ choices: [{ delta: { content: response } }] }) +
      "\n\ndata: [DONE]\n\n";
    await r.fulfill({ contentType: "text/event-stream", body });
  });
try {
  await page.goto(base, { waitUntil: "networkidle", timeout: 90000 });
  await cmd.waitFor();
  if (await btn("Local").count()) {
    await btn("Local").click();
    await btn("Auto cloud").click();
  }
  await cmd.fill("/");
  assert.equal(await page.getByRole("listbox").count(), 0);
  await cmd.fill("");
  await shot("home");
  await ask("2 + 0");
  await answer.getByText("2", { exact: true }).waitFor();
  assert.equal(requests.length, 0);
  await ask("Create a fitness calculator");
  await finish();
  await shot("fitness");
  assert.equal(await card.count(), 0, "Ask about the goal before assuming a metric");
  if (await answer.count()) {
    assert.ok(!(await btn("Retry").count()), "generation failed");
    response = pace;
    await ask(
      "Running pace in minutes per kilometer and speed in km/h using distance in kilometers and time in minutes",
    );
    await finish();
    assert.match(requests.at(-1).text, /fitness calculator/i);
  }
  const distance = card
    .getByRole("spinbutton", { name: /distance|km/i })
    .first();
  const time = card.getByRole("spinbutton", { name: /time|minutes/i }).first();
  await distance.fill("5");
  await time.fill("25");
  await card.locator("output").getByText("5", { exact: true }).waitFor();
  await card.locator("output").getByText("12", { exact: true }).waitFor();
  await shot("pace");
  await distance.fill("0");
  await card.getByText("Check inputs", { exact: true }).first().waitFor();
  await distance.fill("10");
  await card.locator("output").getByText("24", { exact: true }).waitFor();
  const id = await card.getAttribute("data-id");
  response =
    'root = Sheet([h,d,t,pace,speed,seconds])\nseconds = Formula("Duration (seconds)", "t * 60")';
  await ask(
    "Add a live result labeled Duration (seconds) for time in minutes multiplied by sixty. Keep both existing results and inputs.",
  );
  await page.waitForFunction(
    () => !!document.querySelector(".stream,article output:nth-child(2)"),
    null,
    { timeout: 10000 },
  );
  await finish();
  assert.ok(requests.at(-1).base.includes("Formula"));
  assert.equal(await distance.inputValue(), "10");
  assert.equal(await card.getAttribute("data-id"), id);
  await card
    .locator("output")
    .filter({ hasText: /1,?500/ })
    .waitFor();
  await btn("Toggle theme").click();
  await page.setViewportSize({ width: 375, height: 812 });
  await shot("mobile");
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await time.inputValue(), "25");
  assert.equal(await page.getByRole("article").count(), 1);
  if (!live) {
    response =
      'root = Sheet([q])\nq = TextBlock("Time divided by distance gives pace.")';
    await ask("How does this work?");
    await answer.getByText(/Time divided/).waitFor();
    assert.equal(await distance.inputValue(), "10");
    await btn("New tab").click();
    response =
      'root = Sheet([grid])\ngrid = DataGrid("Garden log","Bed|Sown|Water per day")';
    await ask("build a garden watering tracker");
    await card.waitFor();
    await shot("grid");
    assert.equal(await page.getByRole("article").count(), 1);
    await btn("Add row").click();
    await card.getByText("Water per day", { exact: true }).first().waitFor();
    await card.getByLabel("Bed", { exact: true }).fill("Orchard");
    response =
      'root = Sheet([grid])\ngrid = DataGrid("Garden log","Bed|Sown|Water per day|Notes")';
    await ask("Could you please add a Notes column?");
    await card.getByLabel("Notes row 1").waitFor();
    await card.getByRole("button", { name: "Orchard", exact: true }).waitFor();
    assert.deepEqual(requests.at(-1).columns, ["Bed", "Sown", "Water per day"]);
    assert.ok(!JSON.stringify(requests.at(-1)).includes("Orchard"));
    await btn("New tab").click();
    response = 'root = Sheet([f])\nf = Field("Archive name","text",true,"")';
    await ask("Make a form for tracking my saved files");
    await card.getByRole("textbox", { name: /Archive name/ }).fill("Autumn");
    response =
      'root = Sheet([f,p])\np = Field("Payment status","choice",true,"Pending|Received")';
    await ask("Add a payment status field for tracking responses");
    await card.getByRole("combobox", { name: /Payment status/ }).waitFor();
    assert.ok(requests.at(-1).base.includes("Archive name"));
    assert.ok(!JSON.stringify(requests.at(-1)).includes("Autumn"));
    assert.equal(
      await card.getByRole("textbox", { name: /Archive name/ }).inputValue(),
      "Autumn",
    );
    await btn("New tab").click();
    response = 'root = Sheet([unsupported])\nunsupported = Pay("unknown")';
    await ask("Build an events dashboard");
    await btn("Retry").waitFor();
    assert.equal(await page.getByRole("article").count(), 0);
    response = 'root = Sheet([n])\nn = Field("Event name","text",true,"")';
    await btn("Retry").click();
    await page.getByRole("textbox", { name: /Event name/ }).waitFor();
    await shot("recovered");
  }
  assert.deepEqual(errors, []);
  console.log(
    "Verified",
    live ? "live AI" : "controlled SSE",
    requests.length,
    "requests",
  );
} catch (e) {
  await shot("error");
  console.log(errors, (await page.locator("body").innerText()).slice(0, 600));
  throw e;
} finally {
  await browser.close();
}
