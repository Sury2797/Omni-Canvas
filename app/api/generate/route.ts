import { z } from "zod";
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
export async function GET() {
  try {
    return Response.json({ models: await models() });
  } catch {
    return Response.json({
      models: [],
      error:
        "Local model server unavailable. Start Ollama with a text model to enable generation.",
    });
  }
}
export async function POST(req: Request) {
  try {
    if (
      !req.headers.get("content-type")?.startsWith("application/json") ||
      new URL(req.headers.get("origin") || "").host !==
        req.headers.get("host") ||
      !["127.0.0.1", "localhost"].includes(new URL(req.url).hostname)
    )
      throw Error();
    const { model, text, base } = z
      .object({
        model: z.string(),
        text: z.string().min(1).max(4000),
        base: z.string().max(20000),
      })
      .strict()
      .parse(await req.json());
    if (!(await models()).includes(model) || /:cloud$|-cloud$/i.test(model))
      throw Error();
    const res = await fetch(endpoint + "/v1/chat/completions", {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: prompt(text, base),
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
  } catch {
    return Response.json(
      {
        error: "Model unavailable. Check the local server or switch to Local.",
      },
      { status: 503 },
    );
  }
}
