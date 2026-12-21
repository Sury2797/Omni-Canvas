import { authorize, hosted } from "../../../lib/access";
import { guestRequest } from "../../../lib/guestQuota";
import { browsePage, PageError } from "../../../lib/browse";
import { destination } from "../../../lib/publicAddress";
let reads: number[] = [];
let active = 0;
export async function POST(req: Request) {
  if (!(hosted && (await guestRequest(req))) && !(await authorize(req)))
    return Response.json(
      { error: "Reopen the workspace to continue." },
      { status: 403 },
    );
  const size = Number(req.headers.get("content-length"));
  if (
    !(size > 0 && size <= 4096) ||
    !req.headers.get("content-type")?.startsWith("application/json")
  )
    return Response.json(
      { error: "Send one public HTTPS address." },
      { status: 400 },
    );
  const body = await req.json().catch(() => null);
  try {
    if (typeof body?.url !== "string") throw Error();
    destination(body.url);
  } catch {
    return Response.json(
      { error: "Choose a valid public HTTPS URL." },
      { status: 400 },
    );
  }
  const now = Date.now();
  reads = reads.filter((t) => now - t < 60000);
  if (active >= 4 || reads.length >= 30)
    return Response.json(
      { error: "Reader busy. Retry in a minute." },
      { status: 429, headers: { "Retry-After": "60" } },
    );
  reads.push(now);
  active++;
  try {
    const signal = AbortSignal.any([req.signal, AbortSignal.timeout(12000)]);
    return Response.json(await browsePage(body.url, signal), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return Response.json(
      {
        error:
          err instanceof PageError
            ? err.message
            : "Couldn’t reach this page. Try the original site or import saved HTML.",
      },
      { status: 502 },
    );
  } finally {
    active--;
  }
}
