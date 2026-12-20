import { openAIAdapter } from "@openuidev/react-headless";
export async function collect(
  response: Response,
  signal: AbortSignal,
  progress: (partial: string) => void,
  route?: (name: string) => void,
) {
  if (!response.ok || !response.body)
    throw Error("Model unavailable. Check model settings or switch to Local.");
  if (response.headers.get("X-Omni-Stream") === "cloud")
    return collectCloud(response, signal, progress, route);
  let result = "",
    buffer = "",
    done = false,
    usage = 0;
  // Numeric SSE event IDs are sequence numbers. The JSON completion ID is shared by many valid deltas.
  let sequence: number | undefined,
    lastSequence: number | undefined,
    lastPayload = "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const encoder = new TextEncoder();
  const checked = response.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        buffer += chunk.length
          ? decoder.decode(chunk, { stream: true })
          : decoder.decode() + "\n\n";
        if (buffer.length > 100000)
          throw Error("Model response exceeded limits.");
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const l of lines) {
          if (l.startsWith("id:")) {
            const id = l.slice(3).trim();
            sequence = /^\d+$/.test(id) ? Number(id) : undefined;
            continue;
          }
          if (!l.startsWith("data:")) continue;
          const data = l.slice(5).trim();
          if (done) throw Error("Unexpected data after completion.");
          if (sequence !== undefined) {
            const current = sequence;
            sequence = undefined;
            if (current === lastSequence && lastPayload === data) continue;
            if (
              !Number.isSafeInteger(current) ||
              (lastSequence !== undefined && current !== lastSequence + 1)
            )
              throw Error(
                "Stream arrived out of order. Your previous tool is intact. Retry the request.",
              );
            lastSequence = current;
            lastPayload = data;
          }
          if (data === "[DONE]") {
            controller.enqueue(encoder.encode("data: [DONE]\n\n"));
            done = true;
            continue;
          }
          const part = JSON.parse(data);
          if (part.error || part.choices?.[0]?.finish_reason === "length")
            throw Error("Generation incomplete.");
          if (!Array.isArray(part.choices) && !part.usage)
            throw Error("Malformed model response.");
          const content = part.choices?.[0]?.delta?.content;
          if (content != null && typeof content !== "string")
            throw Error("Invalid model fragment.");
          controller.enqueue(encoder.encode("data: " + data + "\n\n"));
          if (part.usage?.total_tokens) usage = Number(part.usage.total_tokens);
        }
      },
      flush(controller) {
        if (buffer.trim() || !done) {
          const tail = (buffer + decoder.decode()).trim();
          if (tail === "data: [DONE]" || tail === "data:[DONE]") {
            done = true;
            controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          } else if (tail)
            throw Error("Stream interrupted. Your previous tool is intact.");
        }
      },
    }),
  );
  for await (const event of openAIAdapter().parse(new Response(checked))) {
    signal.throwIfAborted();
    if (event.type === "TEXT_MESSAGE_CONTENT") {
      result += event.delta;
      if (result.length > 20000) throw Error("Tool too large.");
      progress(result);
    }
  }
  signal.throwIfAborted();
  if (!done || !result)
    throw Error("Stream interrupted. Your previous tool is intact.");
  return { code: result.trim(), usage, provider: undefined };
}
async function collectCloud(
  response: Response,
  signal: AbortSignal,
  progress: (partial: string) => void,
  route?: (name: string) => void,
) {
  const reader = response
    .body!.pipeThrough(new TextDecoderStream())
    .getReader();
  let buffer = "",
    result = "",
    usage = 0,
    provider = "";
  try {
    while (true) {
      signal.throwIfAborted();
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]" && result.trim()) {
          signal.throwIfAborted();
          return { code: result.trim(), usage, provider };
        }
        const event = JSON.parse(data);
        if (event.error)
          throw Error(
            "No cloud route completed. Check keys and quotas or switch to Local.",
          );
        if (event.omniRoute) {
          provider = event.omniRoute;
          result = "";
          usage = 0;
          route?.(provider);
        }
        const text = event.choices?.[0]?.delta?.content;
        if (text) {
          result += text;
          progress(result);
        }
        if (event.usage) usage = event.usage.total_tokens;
      }
    }
    throw Error("Cloud stream interrupted. Retry the request.");
  } finally {
    await reader.cancel();
  }
}
