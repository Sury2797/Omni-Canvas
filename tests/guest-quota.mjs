import assert from "node:assert/strict";
import { reserveGuest } from "../lib/guestQuota.ts";
const req=i=>new Request("https://example.org",{headers:{"cf-connecting-ip":"192.0.2."+i}});
const start=Date.now();
for(let i=0;i<30;i++){
 const r=req(Math.floor(i/6));
 const t=start+60001*i;
 assert.equal(reserveGuest(r,t),0);
 assert(reserveGuest(r,t+1)>0);
 if(i%6===5)assert(reserveGuest(r,t+11000)>0);
}
assert(reserveGuest(req(100),start+3600000)>0);
assert.equal(reserveGuest(req(100),start+86400001),0);
console.log("Quota and expiration passed");

