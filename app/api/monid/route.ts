import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { hosted, authorize } from "../../../lib/access";
import { creditEnabled, reserveCredit } from "../../../lib/credit";
import { autoRead } from "../../../lib/auto-read";
import { guestRequest, reserveGuest } from "../../../lib/guestQuota";
import { createServices } from "../../../lib/services";
import { ServiceError } from "../../../lib/services-search";
import { serviceStream, type Preview } from "../../../lib/service-stream";

export const runtime = "nodejs";
const envelope = z.looseObject({
  id: z.string().regex(/^[\w:.-]{1,120}$/),
  action: z.enum([
    "lookup",
    "list",
    "discover",
    "inspect",
    "review",
    "run",
    "open",
    "check",
    "revoke",
  ]),
});
function createHosted() {
  const db = new DatabaseSync(":memory:");
  const service = createServices(
    db,
    {
      key: process.env.MONID_API_KEY?.trim() ?? "",
      maxUSD: creditEnabled() ? "0.02" : "0",
      reserve: reserveCredit,
      catalog: true,
      reads: creditEnabled()
        ? "tinyfish:/free/search,litescrape:/remoteok/jobs"
        : (process.env.MONID_READ_ENDPOINTS ?? "tinyfish:/free/search"),
    },
    (url, init) => {
      // Account-wide history cannot safely identify a browser's lost response.
      if (String(url).includes("/runs?"))
        throw new ServiceError(
          "Run ID missing. Ask the operator to verify the previous request before retrying.",
        );
      return fetch(url, init);
    },
  );
  return { db, service };
}
let session: ReturnType<typeof createHosted> | undefined;
const calls: number[] = [];
const error = (message: string, status: number) =>
  Response.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
const failure = (e: unknown) =>
  e instanceof ServiceError
    ? /^HTTP 40[13]$/.test(e.message)
      ? "Monid rejected the server key. Check its access in Render."
      : e.message
    : e instanceof z.ZodError
      ? "Unsupported fields or provider response. Inspect the tool again."
      : "Monid is unavailable. Check the receipt before retrying.";
export async function POST(req: Request) {
  if (!hosted) return error("Use the local connector.", 403);
  const guest = await guestRequest(req);
  if (!guest && !(await authorize(req)))
    return error(
      "Cloud access is unavailable. Sign in or reopen the free workspace.",
      403,
    );
  const client = z.uuid().safeParse(req.headers.get("x-omni-services"));
  if (!client.success) return error("Reopen the workspace to connect.", 400);
  const size = Number(req.headers.get("content-length") ?? Infinity);
  if (
    !req.headers.get("content-type")?.startsWith("application/json") ||
    !Number.isInteger(size) ||
    size < 1 ||
    size > 32768
  )
    return error("Use a JSON request under 32 KB.", 413);
  const parsed = envelope.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return error("Unsupported Monid request.", 400);
  const now = Date.now();
  while (calls.length && calls[0] <= now - 60000) calls.shift();
  if (calls.length >= 90)
    return error("Monid is busy. Retry in a minute.", 429);
  calls.push(now);
  try {
    const { db, service } = (session ??= createHosted());
    db.prepare("DELETE FROM ops WHERE created < ?").run(now - 3600000);
    const input = {
      ...parsed.data,
      id: (guest ? "guest:" : "owner:") + parsed.data.id,
    };
    const work = (stage?: (label: string) => void, preview?: Preview) =>
      input.action === "lookup"
        ? autoRead(
            service,
            client.data,
            input.id,
            z.string().max(220).parse(parsed.data.query),
            req.signal,
            !guest || reserveGuest(req) === 0,
            stage ?? (() => {}),
            preview,
          )
        : service.handle(client.data, input, now, stage);
    if (req.headers.get("accept") === "application/x-ndjson")
      return serviceStream(work, failure);
    return Response.json(await work(), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return error(failure(e), 400);
  }
}
