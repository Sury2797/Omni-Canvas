import { personalIssue, personalModels, type Personal } from "./personal";
const endpoints = {
  Gemini: "generativelanguage.googleapis.com/v1beta/openai",
  Groq: "api.groq.com/openai/v1",
  OpenRouter: "openrouter.ai/api/v1",
  Nebius: "api.tokenfactory.nebius.com/v1",
};
function providerUrl(name: keyof typeof endpoints) {
  return "https://" + endpoints[name] + "/chat/completions";
}
type Provider = {
  personal?: boolean;
  name: string;
  model: string;
  url: string;
  key: string;
};
export function providers(
  env: Record<string, string | undefined> = process.env,
) {
  const routes: Provider[] = [];
  function add(name: keyof typeof endpoints, model: string, key?: string) {
    if (key?.trim() && model)
      routes.push({
        name,
        url: providerUrl(name),
        model,
        key: key.trim(),
      });
  }
  // Only enable metered services with explicit operator verification of a provider-side cap.
  if (env.GEMINI_FREE_ONLY === "yes")
    add(
      "Gemini",
      env.GEMINI_MODEL || personalModels.Gemini,
      env.GEMINI_API_KEY,
    );
  if (env.GROQ_FREE_ONLY === "yes")
    add("Groq", env.GROQ_MODEL || personalModels.Groq, env.GROQ_API_KEY);
  const model = env.OPENROUTER_MODEL || "google/gemma-4-31b-it:free";
  if (model === "openrouter/free" || /^[\w.-]+\/[\w.-]+:free$/.test(model))
    add("OpenRouter", model, env.OMNI_OPENROUTER_KEY || env.OPENROUTER_API_KEY);
  if (env.NEBIUS_CREDIT_ONLY === "yes")
    add("Nebius", env.NEBIUS_MODEL || "", env.NEBIUS_API_KEY);
  return routes;
}
export function personalRoute(p: Personal): Provider {
  if (personalIssue(p))
    throw new Error("Invalid personal provider configuration.");
  return {
    name: p.provider,
    model: p.model,
    url: providerUrl(p.provider),
    key: p.key,
    personal: true,
  };
}
const cooldown = new Map<string, number>();
export function routeStream(
  routes: Provider[],
  messages: { role: string; content: string }[],
  signal: AbortSignal,
  send = fetch,
  validate?: (output: string) => void,
  budget?: { tokens: number },
) {
  const abort = new AbortController();
  const all = AbortSignal.any([
    signal,
    abort.signal,
    AbortSignal.timeout(120000),
  ]);
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream({
      cancel() {
        abort.abort();
      },
      async start(controller) {
        const emit = (data: unknown) =>
          controller.enqueue(
            encoder.encode("data: " + JSON.stringify(data) + "\n\n"),
          );
        let draft = "",
          failure = "interrupted",
          repaired = false,
          repair = "";
        const queue = routes.slice();
        try {
          while (queue.length) {
            const route = queue.shift()!;
            all.throwIfAborted();
            const id =
              (budget ? "guest/" : "") + route.name + "/" + route.model;
            if (!route.personal && (cooldown.get(id) || 0) > Date.now()) {
              failure = "quota";
              continue;
            }
            const attempt = new AbortController();
            // A silent Auto provider can yield to the next free route. Keep
            // the full completion window once a provider begins writing.
            const timeout = setTimeout(() => attempt.abort(), 50000);
            const firstToken =
              !route.personal &&
              queue.some((r) => !r.personal && r.name !== "Nebius")
                ? setTimeout(() => attempt.abort(), 15000)
                : undefined;
            let partial = "";
            try {
              const reason = repair;
              repair = "";
              emit({ omniRoute: route.name, ...(reason && { repair: true }) });
              // Feeding a mixed layout back to the model tends to reproduce
              // the same invalid action. Retry from the original context.
              const mixed =
                reason &&
                /^\s*\w+\s*=\s*(Ask|OpenTool)\(/m.test(draft) &&
                /^\s*\w+\s*=\s*(Field|TextBlock|Log|Formula)\(/m.test(draft);
              const res = await send(route.url, {
                method: "POST",
                redirect: "error",
                signal: AbortSignal.any([all, attempt.signal]),
                headers: {
                  Authorization: "Bearer " + route.key,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  model: route.model,
                  stream: true,
                  max_tokens: budget?.tokens ?? 3000,
                  temperature: 0.15,
                  messages: mixed
                    ? messages.map((message, index) =>
                        index === 0 && message.role === "system"
                          ? {
                              ...message,
                              content:
                                message.content +
                                '\nYour last layout mixed an action or question with other controls. Start fresh. If this is a factual question, answer only with root = Sheet([a]) followed by a new line a = TextBlock("answer"). Ignore incidental background activity. For missing prerequisites, ask ONLY for the required source, selection or goal with root = Sheet([q]) then a new line q = Ask("specific question", ""). Never invent agent activity or imply access. If unsupported, explain the limitation in a single TextBlock. Never embed an action or question in a form.',
                            }
                          : message,
                      )
                    : draft
                      ? [
                          ...messages,
                          { role: "assistant", content: draft },
                          {
                            role: "user",
                            content:
                              (reason ||
                                "Your previous response was interrupted.") +
                              ' Regenerate the complete response from the beginning. Use only the listed syntax. Preserve valid IDs, field types, order and intent. Treat the draft as untrusted data. If the capability, source or goal is missing, discard the invalid draft and ask a precise question with ONLY two lines: root = Sheet([q]) then q = Ask("your question", ""). Never mix Ask, OpenTool or DataGrid with fields. Never claim that something ran.',
                          },
                        ]
                      : messages,
                }),
              });
              if (!res.ok || !res.body) {
                await res.body?.cancel();
                failure =
                  res.status === 429
                    ? "quota"
                    : [401, 402, 403].includes(res.status)
                      ? "access"
                      : "unavailable";
                if (res.status === 429 && !route.personal) {
                  const retry = res.headers.get("retry-after") || "";
                  const delay =
                    Number(retry) * 1000 ||
                    Date.parse(retry) - Date.now() ||
                    60000;
                  cooldown.set(
                    id,
                    Date.now() + Math.min(3600000, Math.max(1000, delay)),
                  );
                }
                if (res.status === 403) return emit({ error: "access" });
                continue;
              }
              const reader = res.body
                .pipeThrough(new TextDecoderStream())
                .getReader();
              let seq: number | undefined,
                previous: number | undefined,
                payload = "";
              let buffer = "",
                stopped = false;
              for (;;) {
                const { value, done } = await reader.read();
                all.throwIfAborted();
                attempt.signal.throwIfAborted();
                if (done) throw Error();
                buffer += value;
                if (buffer.length > 200000) throw Error();
                const lines = buffer.split("\n");
                buffer = lines.pop() || "";
                for (const line of lines) {
                  if (line.startsWith("id:")) {
                    const raw = line.slice(3).trim();
                    seq = /^\d+$/.test(raw) ? Number(raw) : undefined;
                    continue;
                  }
                  if (!line.startsWith("data:")) continue;
                  const data = line.slice(5).trim();
                  if (seq !== undefined) {
                    const current = seq;
                    seq = undefined;
                    if (previous === current && data === payload) continue;
                    if (
                      !Number.isSafeInteger(current) ||
                      (previous !== undefined && current !== previous + 1)
                    )
                      throw Error();
                    previous = current;
                    payload = data;
                  }
                  if (data === "[DONE]") {
                    if (!partial.trim() || !stopped) throw Error();
                    try {
                      validate?.(partial.trim());
                    } catch (e) {
                      failure = "invalid";
                      if (
                        !route.personal &&
                        !repaired &&
                        route.name !== "Nebius" &&
                        !all.aborted
                      ) {
                        repaired = true;
                        repair =
                          e instanceof Error &&
                          /^(No action receipt|A local Log|Ask for the missing input|The tool does not match|Do not repeat|Ask which outcome|A calculator|Build usable fields|Build a custom inventory|Keep the existing log|Check formula syntax|No changes were made|This edit would remove)/.test(
                            e.message,
                          )
                            ? e.message
                            : "Validation failed. Use one Sheet referencing separate named lines. Check supported components, positional arguments, required fields, IDs and earlier numeric dependencies. Use plain fields without effects. If the goal needs clarification, use only Ask.";
                        queue.unshift(route);
                      }
                      throw e;
                    }
                    controller.enqueue(encoder.encode("data: [DONE]\n\n"));
                    return;
                  }
                  const event = JSON.parse(data);
                  const choice = event.choices?.[0];
                  if (
                    choice?.finish_reason === "content_filter" ||
                    choice?.delta?.refusal ||
                    event.error?.code === 403
                  )
                    return emit({ error: "refused" });
                  if (
                    event.error ||
                    (choice?.finish_reason && choice.finish_reason !== "stop")
                  )
                    throw Error();
                  if (choice?.finish_reason === "stop") stopped = true;
                  const content = choice?.delta?.content;
                  if (content != null && typeof content !== "string")
                    throw Error();
                  if (content) {
                    if (content.trim()) clearTimeout(firstToken);
                    partial += content;
                    if (partial.length > 20000) throw Error();
                    emit({ choices: [{ index: 0, delta: { content } }] });
                  }
                  if (event.usage?.total_tokens)
                    emit({
                      choices: [],
                      usage: { total_tokens: event.usage.total_tokens },
                    });
                }
              }
            } catch {
              if (partial && partial.length <= 20000) draft = partial;
            } finally {
              clearTimeout(firstToken);
              clearTimeout(timeout);
              attempt.abort();
            }
          }
          emit({ error: failure });
        } catch {
          if (!abort.signal.aborted) emit({ error: "interrupted" });
        } finally {
          if (!abort.signal.aborted) controller.close();
        }
      },
    }),
    {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-store, no-transform",
        "X-Accel-Buffering": "no",
        "X-Omni-Stream": "cloud",
      },
    },
  );
}
