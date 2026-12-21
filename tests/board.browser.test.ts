import test from "node:test";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { chromium } from "playwright";

test(
  "board import, filters, private comparison, download, selection reload, calendar and linked totals",
  { skip: !process.env.BOARD_BROWSER },
  async () => {
    const evidence = process.env.EVIDENCE_DIR || "../qa/air/";
    mkdirSync(evidence, { recursive: true });
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const page = await browser.newPage({
        viewport: { width: 1440, height: 900 },
      });
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(err.message));
      await page.route("**/api/generate", (route) => {
        if (route.request().method() === "GET")
          return route.fulfill({ json: { models: ["Auto cloud"] } });
        assert.equal(route.request().postDataJSON().text, "Create a table for applications");
        const content =
          'root = Sheet([grid])\ngrid = DataGrid("Applications","Title|Company|Date")';
        return route.fulfill({
          contentType: "text/event-stream",
          body:
            "data: " +
            JSON.stringify({ choices: [{ delta: { content } }] }) +
            "\n\ndata: [DONE]\n\n",
        });
      });
      await page.goto(process.env.BASE_URL || "http://127.0.0.1:3210", {
        waitUntil: "networkidle",
        timeout: 90000,
      });
      page.setDefaultTimeout(20000);
      const ask = async (q: string) => {
        const field = page.getByRole("textbox", {
          name: "Command",
          exact: true,
        });
        await field.fill(q);
        await field.press("Enter");
      };
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      await ask("Create a table for applications");
      await button("Import CSV").click();
      await page.getByLabel("Board type").selectOption("jobs");
      await page
        .getByLabel("CSV text")
        .fill(
          "Title,Company,India,Remote,Description\nAndroid,First,Yes,Yes,Kotlin and Jetpack Compose\nAndroid,Second,Yes,Yes,Kotlin\nAndroid,Third,Yes,Yes,Testing\nAndroid,Fourth,Unknown,Yes,Java\nSenior Android,Fifth,Yes,Yes,Java",
        );
      await button("Preview rows").click();
      await button("Use these rows").click();
      const requests: string[] = [];
      page.on("request", (r) => requests.push(r.url()));
      await ask("How many accept India?");
      await page
        .getByText(/4 confirmed, 0 excluded, 1 unknown/)
        .first()
        .waitFor();
      await ask("Keep those, remove senior roles");
      assert.equal(await page.getByRole("row").count(), 4);
      for (let i = 0; i < 20; i++) await button("Remote only").click();
      assert.deepEqual(requests, []);
      await page.getByLabel("Select visible rows").check();
      await page.screenshot({ path: evidence + "board-preview.png" });
      await button("Compare CV").click();
      await page.getByLabel("CV text").fill("Kotlin and private phone 012345");
      await button("Compare privately").click();
      await page
        .getByText("Jetpack Compose", { exact: true })
        .first()
        .waitFor();
      await page.screenshot({ path: evidence + "board-comparison.png" });
      await button("Rows").click();
      await page.reload({ waitUntil: "networkidle", timeout: 90000 });
      await page.getByText("3 selected", { exact: true }).first().waitFor();
      await button("Export").click();
      const file = page.waitForEvent("download", { timeout: 90000 });
      const response = page.waitForResponse(
        (r) => r.url().endsWith("/api/export"),
        { timeout: 85000 },
      );
      await button("Download ZIP").click();
      const exported = await response;
      assert.equal(
        exported.status(),
        200,
        exported.ok() ? "" : (await exported.text()).slice(0, 200),
      );
      assert.equal(exported.headers()["x-verified-rows"], "3");
      assert.equal((await file).suggestedFilename(), "board.zip");
      await button("Saved exports").click();
      await page.getByText(/board.zip · .*bytes/).waitFor();
      const replay = page.waitForEvent("download");
      await button("Download again").click();
      assert.equal((await replay).suggestedFilename(), "board.zip");
      const folder = page.getByRole("button", { name: "Folder", exact: true });
      await folder.waitFor();
      await page.waitForTimeout(900);
      const bounds = await folder.boundingBox();
      assert.ok(bounds && bounds.height < 200 && bounds.width < 300);
      await page.screenshot({ path: evidence + "saved-exports.png" });
      await button("Close menu").click();
      await button("14-day plan").click();
      const events = page.waitForEvent("download");
      await button("Save calendar file").click();
      assert.equal((await events).suggestedFilename(), "study.ics");
      await button("Rows").click();
      await button("Link chart").click();
      await page.getByLabel("Group rows by").waitFor();
      await button("Fit canvas").click();
      await page.screenshot({ path: evidence + "board-chart.png" });
      await page.setViewportSize({ width: 380, height: 780 });
      await button("Fit canvas").click();
      await page.screenshot({ path: evidence + "board-phone.png" });
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  },
);
