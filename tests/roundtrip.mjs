import { chromium } from "playwright";
import { fixtureModel, selectFixture } from "./model-fixture.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
page.setDefaultTimeout(18000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const click = (name) => page.getByRole("button", { name, exact: true }).click();
const ask = async (text) => {
  const input = page.getByLabel("Command", { exact: true });
  await input.fill(text);
  await input.press("Enter");
};
const tab = () => click("New tab");
const file = (name, content) => ({
  name,
  mimeType: "text/plain",
  buffer: Buffer.from(content),
});
try {
  const model = await fixtureModel(page);
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:3210", {
    waitUntil: "networkidle",
    timeout: 90000,
  });
  await selectFixture(page);
  await ask("What is this?");
  await page.getByText(/Select an item/).waitFor();
  await ask("Make a satisfaction survey");
  const rating = page.getByRole("combobox", { name: /rate your experience/ }),
    more = page.getByLabel(/improve/);
  await rating.focus();
  if (await rating.evaluate(el=>getComputedStyle(el).appearance==="base-select")) {
    await rating.press("Space");
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
  } else await rating.press("End");
  assert.equal(await rating.inputValue(),"Poor");
  await more.fill("First response");
  await rating.selectOption("Good");
  assert.equal(await more.count(), 0);
  await rating.selectOption("Fair");
  assert.equal(await more.inputValue(), "");
  await click("Settings");
  await click("Save restore point");
  await page
    .getByText(/revision \d+/i)
    .first()
    .waitFor();
  await click("Close menu");
  await rating.selectOption("Excellent");
  await page.reload();
  await click("Settings");
  await click("Restore tabs and layout");
  assert.equal(await rating.inputValue(), "Fair");
  await tab();
  await ask("Create a college admission form");
  await click("Continue");
  await page.locator("input[aria-invalid=true]:focus").waitFor();
  assert.equal(
    await page
      .getByRole("textbox", { name: /Full name/ })
      .getAttribute("aria-invalid"),
    "true",
  );
  await page.getByRole("textbox", { name: /Full name/ }).fill("Student");
  await page.getByLabel("Email *").fill("student@example.com");
  await click("Continue");
  await page.locator("[data-step]:focus").waitFor();
  assert.equal(await page.getByText(/^Step 2 of /).count(), 1);
  await page.getByLabel("Program *").selectOption("Postgraduate");
  await page.getByLabel("Subject area *").fill("Design");
  await click("Continue");
  await page.getByLabel(/Degree transcript/).waitFor();
  await page.reload();
  await page.getByLabel(/Degree transcript/).waitFor();
  await click("Back");
  await page.getByLabel("Program *").selectOption("Undergraduate");
  await click("Continue");
  assert.equal(await page.getByLabel(/Degree transcript/).count(), 0);
  await click("Back");
  assert.equal(await page.getByLabel("Subject area *").inputValue(), "Design");
  console.log(
    "Survey keyboard branching, restore point and admission steps OK",
  );
  await tab();
  await ask("Draft an email");
  await page
    .getByLabel("Open .eml")
    .setInputFiles(
      file(
        "meeting.eml",
        "From: jobs@example.com\r\nSubject: Interview\r\nMessage-ID: <demo@work.example>\r\n\r\nPlease confirm.",
      ),
    );
  await page.getByText(/Interview · jobs/).click();
  await click("Draft reply");
  const draft = page.getByRole("article", { name: "Reply draft" });
  await draft.getByLabel("Body").fill("I can attend on Monday.");
  const event = page.waitForEvent("download");
  await draft.getByText("Download unsent draft").click();
  const content = await readFile(await (await event).path(), "utf8");
  assert.match(content, /X-Unsent: 1\r\nTo: jobs@example.com/);
  await tab();
  await ask("Extract HTML");
  await page
    .getByLabel("Import HTML")
    .setInputFiles(
      file(
        "menu.html",
        '<title>Menu</title><script>throw Error("untrusted")</script><p>First</p><table><tr><th>Item</th></tr><tr><td>Tea</td></tr></table>',
      ),
    );
  await page.getByText(/Menu · 1/).click();
  await click("Table 1 · 1");
  await page.getByRole("article", { name: "Table 1" }).waitFor();
  await tab();
  model.output =
    'root = Sheet([price,sub,months,cost])\nprice = Field("Purchase price","number",true,"")\nsub = Field("Monthly subscription","number",true,"")\nmonths = Field("Months","number",true,"")\ncost = Formula("Total cost","price + sub * months")';
  await ask("Calculate cost of ownership");
  await page.getByLabel("Purchase price").fill("400");
  await page.getByLabel("Monthly subscription").fill("25");
  await page.getByLabel("Months").fill("12");
  await page.getByText("700", { exact: true }).waitFor();
  await page.getByLabel("Months").fill("2");
  await page.getByText("450", { exact: true }).waitFor();
  model.output = "";
  await click("Fixture");
  await click("Local · on device");
  await tab();
  await ask("Make a note");
  await page
    .getByLabel("Document", { exact: true })
    .fill("Contact email\nStart date\nNumber of seats");
  await ask("Convert this document to a form");
  await page.getByLabel("Contact email").waitFor();
  await ask("Change question three into multiple choice");
  await page.getByLabel("Number of seats").selectOption("Yes");
  await ask("Can this form take payments?");
  await page.getByText(/merchant account/).waitFor();
  await ask("Add payments to this form");
  await page.getByText(/Choose AI to work on this request/).waitFor();
  assert.equal(await page.getByRole("spinbutton").count(), 0);
  await selectFixture(page);
  model.output =
    'root = Sheet([line0,line1,line2,fee,notice])\nfee = Field("Seat deposit","number",false,"")\nnotice = TextBlock("Draft only. A merchant connection is required to accept payment.")';
  await ask("Add payments to this form");
  await page.getByRole("spinbutton", { name: /Seat deposit/ }).waitFor();
  await page.getByText(/A merchant connection is required/).waitFor();
  assert.equal(await page.getByLabel("Number of seats").inputValue(), "Yes");
  await click("Fixture");
  await click("Local · on device");
  await ask("Remember I prefer compact tables");
  await page.reload();
  await page.locator(".compact").waitFor();
  await ask("Forget that preference");
  await page.reload();
  await page.locator(".workspace").waitFor();
  assert.equal(await page.locator(".compact").count(), 0);
  assert.deepEqual(errors, []);
  assert.deepEqual(model.unexpected, []);
  console.log(
    "EML, HTML import, ownership cost, note to form, field conversion, payment draft and memory OK",
  );
} catch (e) {
  console.log((await page.locator("body").innerText()).slice(-1000));
  throw e;
} finally {
  await browser.close();
}
