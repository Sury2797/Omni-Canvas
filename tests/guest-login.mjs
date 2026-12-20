import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome'});
try {
const p=await browser.newPage();
p.on("pageerror",e=>console.log(e.message.slice(0,100)));
await p.goto(process.argv[2],{timeout:120000});
const guest=p.getByRole('button',{name:'Continue With Guest'});
await guest.waitFor({timeout:45000});
assert.equal(await p.getByText(/Continue with Google/i).count(),0);
for(const [width,height] of [[1440,900],[375,812],[320,568]]){
 await p.setViewportSize({width,height});
 assert(await p.locator('.air-gate').evaluate(e=>e.scrollWidth<=e.clientWidth));
 await p.screenshot({path:'../qa/air/login-'+width+'.png'});
}
await p.getByLabel('Show password').click();
assert.equal(await p.locator('#gate-pass').getAttribute('type'),'text');
await guest.click();
await p.locator('.workspace').waitFor();
console.log('guest workspace OK');
await p.reload();await guest.waitFor();
console.log('returned to sign-in OK');
}finally{await browser.close()}