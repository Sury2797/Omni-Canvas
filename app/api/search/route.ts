import { z } from "zod";
import { authorize, hosted, limited } from "../../../lib/access";
import { guestRequest, reserveGuest } from "../../../lib/guestQuota";
import { serviceStream } from "../../../lib/service-stream";
import { research, searchJobs } from "../../../lib/services-search";

// The hosted app can read public indexes without giving access to local service storage.
const query = z.string().trim().min(2).max(140);
const read = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("research"), query }),
  z.strictObject({
    action: z.literal("jobs"),
    query,
    limit: z.number().int().min(1).max(100),
    window: z.enum(["week", "day", "seven", "all"]),
  }),
]);

export async function POST(req: Request) {
  const guest = hosted && (await guestRequest(req));
  if (!guest && !(await authorize(req)))
    return Response.json(
      { error: "Check access to this workspace." },
      { status: 403 },
    );
  if (
    !req.headers.get("content-type")?.startsWith("application/json") ||
    Number(req.headers.get("content-length") ?? (hosted ? Infinity : 0)) > 2048
  )
    return Response.json(
      { error: "Keep the lookup under 140 characters." },
      { status: 413 },
    );
  const parsed = read.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return Response.json(
      { error: "Check your search terms and filters." },
      { status: 400 },
    );
  const delay = guest ? reserveGuest(req) : limited() ? 60 : 0;
  if (delay)
    return Response.json(
      {
        error:
          "Search limit reached. Try again in " +
          Math.ceil(delay / 60) +
          " min.",
      },
      { status: 429, headers: { "Retry-After": String(delay) } },
    );
  const input = parsed.data;
  const load: typeof fetch = (url, init) =>
    fetch(url, {
      ...init,
      signal: init?.signal
        ? AbortSignal.any([req.signal, init.signal])
        : req.signal,
    });
  return serviceStream(
    async (stage) => ({
      result:
        input.action === "jobs"
          ? await searchJobs(input, Date.now(), load, stage)
          : await research(input.query, Date.now(), load, stage),
    }),
    () => "The public sources did not respond. Check the connection and retry.",
  );
}
