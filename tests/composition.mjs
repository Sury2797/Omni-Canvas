import { chromium } from "playwright";
import { createServer } from "node:http";
import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";

const base = process.env.BASE_URL || "http://127.0.0.1:3217";
assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
const live = process.env.OMNI_LIVE_FREE === "1";
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({
  viewport: { width: 1366, height: 850 },
  colorScheme: "light",
});
const requests = [],
  streams = [],
  errors = [];
const server = createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", base);
  res.setHeader("Access-Control-Allow-Headers", "content-type");
  if (req.method === "OPTIONS") return res.end();
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  res.flushHeaders();
  streams.push(res);
});
page.setDefaultTimeout(live ? 125000 : 18000);
page.on("pageerror", (e) => errors.push(e.message));
page.on("request", (r) => {
  if (r.method() === "POST" && r.url() === base + "/api/generate")
    requests.push(r.postDataJSON());
});
const btn = (name) => page.getByRole("button", { name, exact: true });
const cmd = page.getByLabel("Command", { exact: true });
const card = page.getByRole("article").first();
const stream = page.locator(".stream");
const shot = async (name) => {
  await wait(340);
  await page.screenshot({
    path:
      "../qa/generative/" + (live ? "real-" : "controlled-") + name + ".png",
  });
};
const ask = async (text) => {
  await cmd.fill(text);
  await cmd.press("Enter");
};
const next = async (i) => {
  for (let j = 0; j < 160 && !streams[i]; j++) await wait(100);
  assert.ok(streams[i], "missing generation " + i);
  const res = streams[i];
  return {
    send(content) {
      res.write(
        "data: " +
          JSON.stringify({ choices: [{ index: 0, delta: { content } }] }) +
          "\n\n",
      );
    },
    end() {
      res.end("data: [DONE]\n\n");
    },
  };
};
const finish = async () => {
  await stream.waitFor({ state: "hidden" });
  await wait(400);
  console.log((await page.locator("main").innerText()).slice(0, 520));
  assert.equal(await btn("Retry").count(), 0);
};
const intro =
  'root = Sheet([title,group,copies,price,total,budget,estimate,save])\ntitle = TextBlock("Print estimate")\ngroup = Section("Print run","columns")\ncopies = Field("Copies","number",true,"")\n';
const rest =
  'price = Field("Unit price","number",true,"")\ntotal = Formula("Total","copies * price")\nbudget = Meter("Budget used","total","300")\nestimate = Compose("Quote","{copies} copies cost {total}.")\nsave = Log("Save estimate","copies|price|total")';
try {
  if (!live) {
    await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
    await page.route("**/api/generate", (r) =>
      r.request().method() === "GET"
        ? r.fulfill({ json: { models: ["Auto cloud"] } })
        : r.continue({
            url: "http://127.0.0.1:" + server.address().port + "/stream",
          }),
    );
  }
  await page.goto(base, { waitUntil: "networkidle", timeout: 90000 });
  await cmd.waitFor();
  if (await btn("Local").count()) {
    await btn("Local").click();
    await btn("Auto cloud").click();
  }
  assert.equal(await btn("Browse tools").count(), 0);
  await shot("start");
  await cmd.pressSequentially("/jobs");
  assert.equal(await page.getByRole("listbox").count(), 0);
  assert.equal(await cmd.inputValue(), "/jobs");
  if (!live) {
    await cmd.press("Enter");
    const first = await next(0);
    first.send(
      'root = Sheet([q])\nq = Ask("Which role are you looking for?","")',
    );
    first.end();
    await page.getByText("Which role are you looking for?").waitFor();
    assert.equal(requests[0].text, "/jobs");
    assert.equal(await page.locator("article").count(), 0);
    await btn("New tab").click();
  }
  await ask(
    live
      ? "Build a print shop quote tracker. Two numeric inputs labeled Copies and Unit price. Show their product as Total, a live meter against a fixed budget of 300, a copyable sentence using the number of copies and total, and a Save estimate button that stores each quote in local history. No table."
      : "Create a form for estimating printing costs",
  );
  if (!live) {
    const r = await next(1);
    r.send(intro);
    await stream.locator('[data-statement="copies"]').fill("7");
    const node = await stream
      .locator('[data-statement="copies"]')
      .elementHandle();
    assert.equal(await stream.locator("progress").getAttribute("value"), "3");
    r.send(rest);
    await stream.getByRole("meter").waitFor();
    assert.ok(await node.evaluate((n) => n.isConnected && n.value === "7"));
    assert.ok(await btn("Save estimate").isDisabled());
    await stream.locator('[data-statement="price"]').fill("2");
    await stream.getByText("7 copies cost 14.").waitFor();
    await shot("building");
    r.end();
  } else {
    await stream.waitFor();
    await Promise.race([
      stream.locator(".draft-fields").waitFor(),
      stream.waitFor({ state: "hidden" }),
    ]);
    await shot("building");
  }
  await finish();
  assert.equal(await page.locator("article").count(), 1);
  assert.equal(await btn("Add tool").count(), 0);
  const copies = card.getByRole("spinbutton", { name: /copies/i });
  const price = card.getByRole("spinbutton", { name: /price/i });
  if (live) {
    await copies.fill("7");
    await price.fill("2");
  }
  assert.equal(await copies.inputValue(), "7");
  assert.equal(await price.inputValue(), "2");
  assert.ok(await card.getByRole("meter").count());
  assert.ok(
    Math.abs(
      Number(await card.getByRole("meter").getAttribute("aria-valuenow")) -
        14 / 3,
    ) < 0.01,
  );
  await shot("created");
  await card.getByRole("button", { name: /save estimate/i }).click();
  await card.getByText(/1 entry/).waitFor();
  const download = page.waitForEvent("download");
  await card.getByRole("button", { name: "Download", exact: true }).click();
  const entries = JSON.parse(
    await readFile(await (await download).path(), "utf8"),
  );
  assert.ok(entries[0].fields.some((c) => c.value === "14"));
  const id = await card.getAttribute("data-id");
  await ask(
    "Also show a live Half total result calculated as Total divided by 2. Keep all existing fields and actions.",
  );
  if (!live) {
    const r = await next(2);
    r.send(
      'root = Sheet([title,group,copies,price,total,half,budget,estimate,save])\nhalf = Formula("Half total","total/2")',
    );
    await stream.getByLabel("Half total", { exact: true }).waitFor();
    assert.equal(
      (
        await stream.getByLabel("Half total", { exact: true }).innerText()
      ).trim(),
      "7",
    );
    await shot("refining");
    r.end();
  } else await stream.waitFor();
  await finish();
  assert.ok(requests.at(-1).base.includes("Formula"));
  assert.ok(!JSON.stringify(requests.at(-1)).includes(entries[0].time));
  assert.equal(await card.getAttribute("data-id"), id);
  await card.locator("output").filter({ hasText: /^7$/ }).waitFor();
  await btn("Toggle theme").click();
  await page.setViewportSize({ width: 360, height: 780 });
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await copies.inputValue(), "7");
  await card.getByText(/1 entry/).waitFor();
  await shot("phone");
  assert.ok(await card.evaluate((el) => el.scrollWidth <= el.clientWidth + 2));
  if (!live) {
    assert.ok(await btn("Close Canvas 2").isEnabled());
    await ask("Refine the labels");
    await next(3);
    await btn("New tab").click();
    await ask("Create a table");
    const r = await next(4);
    r.send('root = Sheet([q])\nq = Ask("Which columns should it contain?","")');
    r.end();
    await page.getByText("Which columns should it contain?").waitFor();
    await page.getByRole("tab", { name: "Canvas 2", exact: true }).click();
    await btn("Retry").waitFor();
    assert.equal(await cmd.inputValue(), "Refine the labels");
    assert.equal(await copies.inputValue(), "7");
    await page.setViewportSize({ width: 1280, height: 835 });
    await btn("New tab").click();
    await ask("Build a short form for a workshop");
    const original = await next(5);
    original.send(
      'root = Sheet([label,code])\nlabel = Field("Workshop name","text",true,"")\ncode = Field("Reference code","text",true,"")',
    );
    original.end();
    const workshop = card.getByRole("textbox", { name: /Workshop name/ });
    const code = card.getByRole("textbox", { name: /Reference code/ });
    await workshop.fill("Ceramics");
    await code.fill("4831");
    for (const i of [6, 7]) {
      await ask("Remove the reference code field");
      const remove = await next(i);
      remove.send("root = Sheet([label])\ncode = null");
      remove.end();
      await btn("Apply changes").waitFor();
      assert.equal(await code.inputValue(), "4831");
      if (i === 6) await shot("edit-review");
      if (i === 6) await btn("Keep current version").click();
      else await btn("Apply changes").click();
    }
    await code.waitFor({ state: "hidden" });
    assert.equal(await workshop.inputValue(), "Ceramics");
    await btn("New tab").click();
    await ask("Create a request form for individual and team reservations");
    const reservation = await next(8);
    reservation.send(
      'root = Sheet([kind,team,notes])\nkind = Field("Reservation","choice",true,"Individual|Team")\nteam = Field("Team name","text",true,"","kind=Team")\n',
    );
    const kind = stream.getByRole("combobox", { name: /Reservation/ });
    const team = stream.getByRole("textbox", { name: /Team name/ });
    await kind.selectOption("Team");
    await team.fill("First draft");
    await kind.selectOption("Individual");
    await team.waitFor({ state: "hidden" });
    await kind.selectOption("Team");
    assert.equal(await team.inputValue(), "");
    await team.fill("North");
    reservation.send('notes = Field("Notes","long",false,"")');
    reservation.end();
    assert.equal(
      await card.getByRole("textbox", { name: /Team name/ }).inputValue(),
      "North",
    );
    assert.ok(!requests.some((r) => JSON.stringify(r).includes("4831")));
  }
  assert.deepEqual(errors, []);
  console.log(
    live ? "Live model" : "Controlled stream",
    "composition, interaction, export, edit and reload passed",
  );
} catch (e) {
  console.log(errors, (await page.locator("body").innerText()).slice(0, 650));
  await shot("failure");
  throw e;
} finally {
  server.closeAllConnections();
  server.close();
  await browser.close();
}
