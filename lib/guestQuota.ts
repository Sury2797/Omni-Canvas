import { isIP } from "node:net";
const day = 86400000;
const events: { address: string; time: number }[] = [];

// Guests may use the demo identity, never its Supabase bearer or storage.
let verification:
  | { email: string; owner: string; until: number; result: Promise<boolean> }
  | undefined;
async function verifyDemo(email: string, password: string, owner: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const apikey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!apikey || !url?.startsWith("https://")) return false;
  const response = await fetch(
    new URL("/auth/v1/token?grant_type=password", url),
    {
      method: "POST",
      headers: { apikey, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    },
  );
  if (!response.ok) {
    const code = (await response.json().catch(() => null))?.error_code;
    // Only log known operator actions. Never log the auth response or identity.
    const reason =
      code === "email_not_confirmed"
        ? "confirm demo email"
        : code === "invalid_credentials"
          ? "check demo login"
          : "check auth service";
    console.warn("Guest verification failed", response.status, reason);
    return false;
  }
  const { user, access_token, expires_in } = await response.json();
  return (
    !!access_token &&
    expires_in >= 300 &&
    !!user?.id &&
    user.id !== owner &&
    user.email?.toLowerCase() === email.toLowerCase()
  );
}

export async function guestRequest(req: Request) {
  const origin = process.env.OMNI_ORIGIN || process.env.RENDER_EXTERNAL_URL;
  if (
    !origin?.startsWith("https://") ||
    req.headers.get("host") !== new URL(origin).host ||
    req.headers.get("x-omni-guest") !== "1" ||
    req.headers.has("authorization") ||
    (req.method !== "GET" && req.headers.get("origin") !== origin)
  )
    return false;

  const email = process.env.OMNI_GUEST_EMAIL?.trim();
  const password = process.env.OMNI_GUEST_PASSWORD;
  const owner = process.env.OMNI_OWNER_ID;
  if (!email && !password) return !process.env.RENDER;
  if (!email || !password || !owner) {
    console.warn("Guest verification missing server settings");
    return false;
  }
  const now = Date.now();
  if (
    verification &&
    verification.email === email &&
    verification.owner === owner &&
    now < verification.until
  )
    return verification.result;

  // Collapse concurrent sign-ins. Back off briefly on errors to avoid a login storm.
  const check = {
    email,
    owner,
    until: now + 30000,
    result: verifyDemo(email, password, owner).catch(() => {
      console.warn("Guest verification could not reach Supabase");
      return false;
    }),
  };
  verification = check;
  if (await check.result) check.until = now + 240000;
  return check.result;
}
// Synchronous reservation before the first provider call. Never refund aborted streams.
export function reserveGuest(req: Request, now = Date.now()) {
  const raw =
    req.headers.get("cf-connecting-ip") ||
    req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
    "";
  const address = isIP(raw) ? raw : "shared";
  while (events.length && events[0].time <= now - day) events.shift();
  const own = events.filter((e) => e.address === address);
  const minute = events.filter((e) => e.time > now - 60000);
  const until = Math.max(
    events.length >= 30 ? events[0].time + day : 0,
    own.length >= 6 ? own[0].time + day : 0,
    minute.length >= 4 ? minute[0].time + 60000 : 0,
    own.length ? own[own.length - 1].time + 10000 : 0,
  );
  if (until > now) return Math.ceil((until - now) / 1000);
  events.push({ address, time: now });
  return 0;
}
