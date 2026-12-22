import { guestRequest, reserveGuest } from "../../../lib/guestQuota";
function testerRoutes() {
  return providers().filter((r) => r.name === "Gemini" || r.name === "Groq");
}
import { accountRole, authorize, hosted, limited } from "../../../lib/access";
import {
  personalSchema,
  personalName,
  personalIssue,
} from "../../../lib/personal";
import {
  providers,
  personalRoute,
  routeStream,
} from "../../../lib/cloudRouter";
import { z } from "zod";
import { validateGeneration, validateGridEdit } from "../../../lib/program";
import { prompt } from "../../../lib/generator";
const endpoint = "http://127.0.0.1:11434";
async function models() {
  const res = await fetch(endpoint + "/api/tags", {
    cache: "no-store",
    signal: AbortSignal.timeout(2000),
    redirect: "error",
  });
  if (!res.ok) throw Error();
  const list = z
    .object({ models: z.array(z.object({ name: z.string().min(1).max(120) })) })
    .parse(await res.json());
  return list.models.map((m) => m.name).slice(0, 24);
}
const auto = "Auto cloud";
export async function GET(req: Request) {
  const role = hosted && guestRequest(req) ? "free" : await accountRole(req);
  const guest = role === "free";
  if (!role)
    return new Response(null, { status: 403 });
  const names = (guest ? testerRoutes() : providers()).map((r) => r.name);
  const local = hosted ? [] : await models().catch(() => []);
  return Response.json(
    {
      ...(guest ? { freeAccount: true } : {}),
      models: [
        ...(names.some((n) => n !== "Nebius") ? [auto, ...names] : names),
        ...local,
      ],
      cloud: names,
      error: names.length
        ? "Cloud sends your request and selected layout to " +
          names.join(", ") +
          ". Auto only uses free routes and may retry a draft once for repair. Leave private data out of prompts."
        : local.length
          ? undefined
          : "No models configured. Check server settings or start Ollama.",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
export async function POST(req: Request) {
  try {
    const guest = hosted && (await guestRequest(req));
    if (
      (!guest && !(await authorize(req))) ||
      !req.headers.get("content-type")?.startsWith("application/json")
    )
      return new Response(null, { status: 403 });
    if (!guest && limited()) return new Response(null, { status: 429 });
    if (
      guest &&
      (!req.headers.has("content-length") ||
        Number(req.headers.get("content-length")) > 32000)
    )
      return new Response(null, { status: 413 });
    const { model, text, base, columns, personal } = z
      .object({
        model: z.string(),
        personal: personalSchema.optional(),
        text: z.string().min(1).max(4000),
        base: z.string().max(20000),
        columns: z.array(z.string().min(1).max(80)).min(1).max(20).optional(),
      })
      .strict()
      .parse(await req.json());
    if (guest && (text.length > 1200 || base.length > 8000))
      return new Response(null, { status: 413 });
    if (
      personal
        ? model !== personalName(personal) || personalIssue(personal)
        : model.startsWith("My ")
    )
      return new Response(null, { status: 400 });
    const routes = personal
      ? [personalRoute(personal)]
      : (guest ? testerRoutes() : providers()).filter((r) =>
          model === auto ? r.name !== "Nebius" : model === r.name,
        );
    if (guest) {
      if (!routes.length) return new Response(null, { status: 403 });
      const retry = reserveGuest(req);
      if (retry)
        return new Response(null, {
          status: 429,
          headers: { "Retry-After": String(retry) },
        });
    }
    if (columns && base) return new Response(null, { status: 400 });
    if (routes.length)
      return routeStream(
        routes,
        prompt(text, base, columns),
        req.signal,
        fetch,
        (code) => {
          if (columns) validateGridEdit(code, columns);
          else validateGeneration(text, base, code);
        },
        guest ? { tokens: 1500 } : undefined,
      );
    if (hosted) throw Error();
    if (!(await models()).includes(model) || /:cloud$|-cloud$/i.test(model))
      throw Error();
    const res = await fetch(endpoint + "/v1/chat/completions", {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: prompt(text, base, columns),
        stream: true,
        stream_options: { include_usage: true },
        max_tokens: 1800,
        temperature: 0.15,
      }),
      signal: AbortSignal.any([req.signal, AbortSignal.timeout(120000)]),
    });
    if (!res.ok || !res.body) throw Error();
    return new Response(res.body, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError)
      return new Response(null, { status: 400 });
    return Response.json(
      {
        error: "Model unavailable. Check the local server or switch to Local.",
      },
      { status: 503 },
    );
  }
}
