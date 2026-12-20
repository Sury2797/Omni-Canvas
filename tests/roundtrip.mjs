import { chromium } from "playwright";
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
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:3210", {
    waitUntil: "networkidle",
    timeout: 90000,
  });
  await ask("What is this?");
  await page.getByText(/Select an item/).waitFor();
  await ask("Make a satisfaction survey");
  const rating = page.getByLabel(/rate your experience/),
    more = page.getByLabel(/improve/);
  await rating.focus();
  await rating.press("End");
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
  await page.locator('input[aria-invalid=true]:focus').waitFor();
  assert.equal(await page.getByLabel(/Full name/).getAttribute("aria-invalid"), "true");
  await page.getByLabel(/Full name/).fill("Student");
  await page.getByLabel("Email *").fill("student@example.com");
  await click("Continue");
  await page.locator('[data-step]:focus').waitFor();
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
  await ask("Calculate cost of ownership");
  await page.getByLabel("Purchase price").fill("400");
  await page.getByLabel("Monthly subscription").fill("25");
  await page.getByText("700", { exact: true }).waitFor();
  await page.getByLabel("Months").fill("2");
  await page.getByText("450", { exact: true }).waitFor();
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
  await page.getByLabel(/Amount requested/).waitFor();
  await ask("Remember I prefer compact tables");
  await page.reload();
  await page.locator(".compact").waitFor();
  await ask("Forget that preference");
  await page.reload();
  await page.locator(".workspace").waitFor();
  assert.equal(await page.locator(".compact").count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "EML, HTML import, ownership cost, note to form, field conversion, payment draft and memory OK",
  );
} catch (e) {
  console.log((await page.locator("body").innerText()).slice(-1000));
  throw e;
} finally {
  await browser.close();
}
