export const hosted =
  !!process.env.RENDER || process.env.NEXT_PUBLIC_OMNI_HOSTED === "yes";
let requests: number[] = [];
export async function accountRole(req: Request) {
  const origin = req.headers.get("origin");
  if (!hosted) {
    // Next can normalize the internal URL to localhost when bound to 127.0.0.1.
    const host = req.headers.get("host") || "";
    return /^(127\.0\.0\.1|localhost)(:\d{1,5})?$/.test(host) &&
      (req.method === "GET" || origin === "http://" + host)
      ? "owner"
      : null;
  }
  const expected = process.env.OMNI_ORIGIN || process.env.RENDER_EXTERNAL_URL;
  const owner = process.env.OMNI_OWNER_ID;
  const authorization = req.headers.get("authorization");
  if (
    !expected?.startsWith("https://") ||
    !owner ||
    !authorization?.startsWith("Bearer ") ||
    req.headers.get("host") !== new URL(expected).host ||
    (req.method !== "GET" && origin !== expected)
  )
    return null;
  const res = await fetch(
    process.env.NEXT_PUBLIC_SUPABASE_URL + "/auth/v1/user",
    {
      headers: {
        authorization,
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    },
  ).catch(() => null);
  if (!res?.ok) return null;
  const user = await res.json();
  if (user.id === owner) return "owner";
  const email = process.env.OMNI_GUEST_EMAIL?.trim().toLowerCase();
  return user.id &&
    user.email_confirmed_at &&
    email &&
    user.email?.toLowerCase() === email
    ? "free"
    : null;
}
export async function authorize(req: Request) {
  return (await accountRole(req)) === "owner";
}
export function limited() {
  requests = requests.filter((t) => t > Date.now() - 60000);
  if (requests.length >= 8) return true;
  requests.push(Date.now());
  return false;
}
