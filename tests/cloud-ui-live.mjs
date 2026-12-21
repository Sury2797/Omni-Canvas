import {chromium} from "playwright"
import assert from "node:assert/strict"
const base="http://127.0.0.1:3211"
const browser=await chromium.launch({channel:"chrome"})
try{
 const page=await browser.newPage({viewport:{width:1366,height:820}})
 const button=name=>page.getByRole("button",{name,exact:true})
 const cmd=page.getByLabel("Command",{exact:true})
 const dir="../qa/air/"
 const ask=async text=>{
 const response=page.waitForResponse(r=>r.url()===base+"/api/generate"&&r.request().method()==="POST",{timeout:90000})
 await cmd.fill(text);await cmd.press("Enter")
 const r=await response
 const s=await page.evaluate(()=>window.copy)
 console.log("HTTP",r.status(), "routes", [...s.matchAll(/"omniRoute":"(\w+)"/g)].map(m=>m[1]),"fragments",s.split('"delta"').length-1,"finished",s.includes("[DONE]"),"base supplied",!!r.request().postDataJSON().base)
 assert.ok(s.includes("[DONE]"))
 await page.waitForTimeout(1200)
 }
 await page.addInitScript(()=>{
 const f=window.fetch
 window.fetch=async(...args)=>{
 const r=await f(...args)
 if(args[0]==="/api/generate"&&args[1]?.method==="POST")window.copy=r.clone().text()
 return r
 }
 })
 await page.goto(base,{timeout:60000})
 if(await button("Local").count()){
   await button("Local").click()
   await button("Auto cloud").click()
 }
 await ask('Build a form with exactly two required plain fields, "Project" of type text and "Hours" of type number. No custom controls or text effects.')
 const name=page.getByLabel(/^Project\b/i).filter({visible:true}).last()
 await page.screenshot({path:dir+"cloud-start.png"});await name.fill("Sable 47",{timeout:12000})
 await name.blur()
 await page.waitForTimeout(800)
 await page.screenshot({path:dir+"cloud-created.png"})
 if(process.argv.includes("--switch")){
   const before = await name.getAttribute("id")
   let posts = 0
   page.on("request",r=>{if(r.url()===base+"/api/generate"&&r.method()==="POST")posts++})
   for(const provider of ["Groq","OpenRouter","Nebius","Auto cloud"]){
     await page.locator(".model-picker:visible").first().click()
     await button(provider).click()
     await page.locator(".model-picker:visible").first().getByText(provider,{exact:true}).waitFor({timeout:4000})
     assert.equal(await name.inputValue(),"Sable 47")
     assert.equal(await name.getAttribute("id"),before)
   }
   assert.equal(posts,0)
   console.log("Provider changes retained the draft without generation")
 }
 await button("Toggle theme").click()
 await ask('Update this form by adding a required plain text field labeled "Supervisor". Retain the other fields and IDs.')
 await page.getByText(/Supervisor/i).first().waitFor({timeout:8000})
 await page.reload()
 await page.getByText(/Supervisor/i).first().waitFor({timeout:12000})
 assert.equal(await name.inputValue(),"Sable 47")
 await page.screenshot({path:dir+"cloud-edited.png"})
 console.log("Live edit, answer retention, theme toggle and reload passed")
}catch(e){throw e}finally{await browser.close()}
