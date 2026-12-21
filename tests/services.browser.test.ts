import test from "node:test";
import { readServiceStream } from "../lib/service-stream";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";

test(
  "public Android jobs and research reach a linked saved board without Monid",
  { skip: process.env.OMNI_PUBLIC_READS !== "1", timeout: 240000 },
  async () => {
    const browser = await chromium.launch({ channel: "chrome" });
    const evidence =
      (process.env.AIR_EVIDENCE_DIR || "../qa/evidence/") + "services-";
    mkdirSync("../qa/evidence", { recursive: true });
    try {
      for (const mode of ["jobs", "research"]) {
        const page = await browser.newPage({
          viewport: { width: 1440, height: 960 },
        });
        const errors: string[] = [];
        const events: string[] = [];
        page.on("pageerror", (e) => errors.push(e.message));
        page.on("request", (r) => {
          if (r.url().endsWith("/api/services"))
            events.push(r.postDataJSON().action);
        });
        page.setDefaultTimeout(30000);
        // Chrome may evict a streamed body before Playwright can request it.
        await page.addInitScript((action) => {
          const real = window.fetch;
          window.fetch = async (url, options) => {
            const response = await real(url, options);
            if (
              url === "/api/services" &&
              JSON.parse(String(options?.body)).action === action
            )
              Object.assign(window, {
                publicSearchBody: response.clone().text(),
              });
            return response;
          };
        }, mode);
        const shot = async (name: string) =>
          page.screenshot({ path: evidence + mode + "-" + name + ".png" });
        try {
          await page.goto(process.env.BASE_URL || "http://127.0.0.1:3210", {
            waitUntil: "domcontentloaded",
            timeout: 90000,
          });
          const command = page.getByRole("textbox", {
            name: "Command",
            exact: true,
          });
          await command.fill(
            mode === "jobs"
              ? "Find 30 remote Android jobs posted this week."
              : "Research Android",
          );
          await command.press("Enter");
          const button = page.getByRole("button", {
            name: mode === "jobs" ? "Search remote jobs" : "Find sources",
          });
          await button.waitFor();
          await shot("controls");
          const field = page.getByLabel(
            mode === "jobs" ? "Remote role or keyword" : "Research topic",
          );
          if (mode === "jobs")
            assert.equal(await field.inputValue(), "Android");
          else await field.fill("Android");
          const run = async () => {
            const response = page.waitForResponse(
              (r) =>
                r.url().endsWith("/api/services") &&
                r.request().postDataJSON().action === mode,
              { timeout: 75000 },
            );
            await button.click();
            const res = await response;
            assert.match(res.headers()["content-type"], /ndjson/);
            await page.waitForFunction(() => "publicSearchBody" in window);
            const body = await page.evaluate(
              () =>
                (
                  window as unknown as Window & {
                    publicSearchBody: Promise<string>;
                  }
                ).publicSearchBody,
            );
            const stages: string[] = [];
            const content = await readServiceStream(
              new Response(body),
              (stage) => stages.push(stage),
            );
            console.log(mode, stages);
            assert.ok(stages.length && content.result);
            return content.result;
          };
          let result = await run();
          const extendWindow = mode === "jobs" && !result.rows.length;
          if (extendWindow) {
            console.log("Empty calendar week", result.message);
            await page.getByText("No matching results").waitFor();
            await shot("empty-week");
            await page
              .getByRole("combobox", { name: /Posted/ })
              .selectOption("seven");
            result = await run();
          }
          const { rows, message } = result;
          console.log(mode, message);
          assert.ok(
            rows.length > 0,
            "No listings available in current public feed",
          );
          const board = page.getByRole("button", { name: /Create board/ });
          await board.scrollIntoViewIfNeeded();
          await shot("results");
          await board.click();
          await page.locator("article").nth(1).waitFor();
          await page.waitForTimeout(650);
          await page.reload();
          await page.locator("article").nth(1).waitFor();
          assert.equal(await page.locator("article").count(), 2);
          await shot("restored");
          assert.deepEqual(errors, []);
          assert.deepEqual(
            events.filter((a) => a !== "list"),
            extendWindow ? ["jobs", "jobs"] : [mode],
          );
          writeFileSync(
            evidence + mode + ".json",
            JSON.stringify(
              {
                time: new Date().toISOString(),
                message,
                events,
                errors,
                restored: true,
                sources: rows.map((r: Record<string, string>) => ({
                  title: r.Title,
                  url: r.URL,
                  source: r.Source,
                  india: r.India,
                  posted: r.Posted,
                })),
              },
              null,
              2,
            ),
          );
        } catch (e) {
          await shot("error");
          console.log(
            (await page.locator("body").innerText()).slice(0, 700),
            errors,
          );
          throw e;
        } finally {
          await page.close();
        }
      }
    } finally {
      await browser.close();
    }
  },
);
