import { chromium } from "playwright";
import assert from "node:assert/strict";

const base = process.env.BASE_URL;
assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", e=>errors.push(e.message));
  const cmd = page.getByLabel("Command",{exact:true});
  const enter = () => page.getByText("Open free workspace",{exact:true}).click();
  let calls = 0;
  let available = false;
  await page.route("**/api/generate", r=>{
    if(r.request().method()==="POST") calls++;
    return r.fulfill({json:{models:available?["Auto cloud","Groq"]:[], cloud:available?["Groq"]:[]}});
  });
  await page.goto(base);
  await enter();
  await cmd.waitFor();
  assert.equal(await page.locator(".model-picker:visible").first().innerText(),"Local","guest with no providers stays local");
  await cmd.fill("keep my work");
  await page.locator(".saved",{hasText:"Saved locally"}).waitFor();
  await page.evaluate(()=>sessionStorage.setItem("omni.pending.v1","{incomplete"));
  available = true;
  await page.reload();
  await enter();
  await cmd.waitFor();
  assert.equal(await cmd.inputValue(),"keep my work");
  assert.equal(await page.locator(".model-picker:visible").first().innerText(),"Local");
  assert.equal(calls,0);
  assert.deepEqual(errors,[]);
  console.log("Guest respects runtime availability, opens stored work despite damaged journal and keeps Local.");
}finally{await browser.close()}
