import { chromium } from "playwright";
import assert from "node:assert/strict";
const base="https://omnicanvas-air.onrender.com";
const browser=await chromium.launch({channel:"chrome"});
try{
const page=await browser.newPage({viewport:{width:1280,height:560}});
const dir="../qa/air/";
const btn=name=>page.getByRole("button",{name,exact:true});
await page.addInitScript(()=>{
 const original=window.fetch;
 window.fetch=async (...args)=>{
 const r=await original(...args);
 if(args[0]==="/api/generate" && args[1]?.method==="POST")window.copy=r.clone().text();
 return r;
 };
});
await page.goto(base,{timeout:100000});
await btn("Continue With Guest").click();
await btn("Auto cloud").waitFor({timeout:10000});
const prompt=page.getByLabel("Command",{exact:true});
async function ask(text,cut=false){
 if(cut)await page.setExtraHTTPHeaders({"X-Omni-First-Budget":"64"});
 const got=page.waitForResponse(r=>r.url()===base+"/api/generate"&&r.request().method()==="POST",{timeout:30000});
 await prompt.fill(text);await prompt.press("Enter");
 const res=await got;
 console.log("POST",res.status(),"base length",res.request().postDataJSON().base.length);
 assert.equal(res.status(),200);
 const stream=await page.evaluate(()=>window.copy);
 const attempts=stream.split('data: {"omniRoute":"').slice(1).map(part=>[part.split('"')[0],part.split('"delta"').length-1]);
 console.log("route fragments",attempts,"completed",stream.includes("[DONE]"));
 assert(stream.includes("[DONE]"));
 if(cut)assert(attempts.length===2 && attempts.every(x=>x[1]>0));
 await page.waitForTimeout(900);
}
await ask('Build a form with exactly two required plain fields, "Project" of type text and "Hours" of type number. No custom controls or text effects.');
console.log((await page.locator('body').innerText()).slice(-450));await page.screenshot({path:dir+'guest-check.png'});
const field=page.locator('article input[type=text], article input:not([type])').first();
await field.fill("Sable 47",{timeout:12000});await field.blur();
await page.waitForTimeout(10500);
await ask('Update this form by adding plain text fields Supervisor, Department, Venue and City. Retain Project and Hours unchanged including IDs. No effects or custom widgets.',true);
await page.getByText(/Supervisor/i).first().waitFor({timeout:10000});
assert.equal(await field.inputValue(),"Sable 47");
for(const [width,height] of [[1280,560],[1366,820],[390,844]]){
 await page.setViewportSize({width,height});
 await page.waitForTimeout(700);
 const a=await page.locator("article[data-id]:visible").first().boundingBox();
 const b=await page.locator(".plane").boundingBox();
 console.log(width,a,b);
 await page.screenshot({path:dir+"guest-"+width+".png"});
 assert(a.y>=b.y-1 && a.y+a.height<=b.y+b.height+1);
}
await page.reload();await btn("Continue With Guest").click();
await page.getByText(/Supervisor/i).first().waitFor();
assert.equal(await field.inputValue(),"Sable 47");
console.log("Guest persistence passed");
}finally{await browser.close()}
