import { ZodError } from "zod";
import { serviceStream } from "../../../lib/service-stream";
const failure = (e: unknown) =>
  e instanceof ServiceError
    ? e.message
    : e instanceof ZodError || e instanceof SyntaxError
      ? "Invalid input or unsupported provider response. Check the fields and try again."
      : "Service unavailable. Check the connection and existing receipts.";
import { acceptsLocal, localServices } from "../../../lib/services";
import { ServiceError } from "../../../lib/services-search";

export const runtime = "nodejs";
let services: ReturnType<typeof localServices> | undefined;

export async function POST(request: Request) {
  const headers = request.headers;
  const owner = headers.get("x-omni-services");
  if (
    !owner ||
    !acceptsLocal(headers) ||
    !headers.get("content-type")?.startsWith("application/json")
  ) {
    return Response.json(
      { error: "Local workspace required." },
      { status: 403 },
    );
  }
  const size = Number(headers.get("content-length") ?? Infinity);
  if (!Number.isInteger(size) || size > 32768)
    return Response.json(
      { error: "Limit requests to 32 KB." },
      { status: 413 },
    );
  try {
    const body = await request.json();
    services ??= localServices();
    const current = services;
    if (headers.get("accept") === "application/x-ndjson")
      return serviceStream(
        (stage) => current.handle(owner, body, Date.now(), stage),
        failure,
      );
    return Response.json(await services.handle(owner, body), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    const error =
      e instanceof ServiceError
        ? e.message
        : e instanceof ZodError || e instanceof SyntaxError
          ? "Invalid input or unsupported provider response. Check the fields and try again."
          : "Service unavailable. Check the connection and existing receipts.";
    return Response.json({ error }, { status: 400 });
  }
}
