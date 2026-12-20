import { isIP } from "node:net";
const day = 86400000;
const events: { address: string; time: number }[] = [];
export function guestRequest(req: Request) {
  const origin = process.env.OMNI_ORIGIN || process.env.RENDER_EXTERNAL_URL;
  return !!origin?.startsWith("https://") &&
    req.headers.get("host") === new URL(origin).host &&
    req.headers.get("x-omni-guest") === "1" &&
    !req.headers.has("authorization") &&
    (req.method === "GET" || req.headers.get("origin") === origin);
}
// Synchronous reservation before the first provider call. Never refund aborted streams.
export function reserveGuest(req: Request, now = Date.now()) {
  const raw = req.headers.get("cf-connecting-ip") ||
    req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "";
  const address = isIP(raw) ? raw : "shared";
  while (events.length && events[0].time <= now-day) events.shift();
  const own = events.filter(e=>e.address===address);
  const minute = events.filter(e=>e.time>now-60000);
  const until = Math.max(
    events.length>=30 ? events[0].time+day : 0,
    own.length>=6 ? own[0].time+day : 0,
    minute.length>=4 ? minute[0].time+60000 : 0,
    own.length ? own[own.length-1].time+10000 : 0
  );
  if(until>now) return Math.ceil((until-now)/1000);
  events.push({address,time:now});
  return 0;
}
