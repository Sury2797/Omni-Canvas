import { openAIAdapter } from "@openuidev/react-headless";
export async function collect(
  response: Response,
  signal: AbortSignal,
  progress: (partial: string) => void,
  route?: (name: string, repair?: boolean) => void,
) {
  if (!response.ok || !response.body) {
    if (response.status === 403)
      throw Error(
        "Generation is unavailable for this session. Check access or sign in again.",
      );
    if (response.status === 429)
      throw Error("Request limit reached. Wait a minute and retry.");
    if (response.status === 413)
      throw Error(
        "The request or selected tool is too large. Shorten it and retry.",
      );
    if (response.status === 400)
      throw Error("Check the length of your request and selected tool.");
    throw Error(
      "Model unavailable. Choose another model or check server settings.",
    );
  }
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
  route?: (name: string, repair?: boolean) => void,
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
      if (buffer.length > 200000)
        throw Error("Response exceeded the size limit.");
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
        if (event.error) {
          const reasons = new Map([
            [
              "quota",
              "The provider is rate limited. Wait a minute or choose a different model.",
            ],
            [
              "access",
              "The provider denied access. Check model settings or choose another provider.",
            ],
            [
              "invalid",
              "I couldn’t verify this layout. Your work is unchanged. Try a simpler request or a different model.",
            ],
            ["refused", "The model declined this request. Try rephrasing it."],
            [
              "unavailable",
              "The selected provider is unavailable. Try another model.",
            ],
          ]);
          throw Error(
            reasons.get(event.error) ||
              "The connection ended early. Your work is unchanged. Retry the request.",
          );
        }
        if (event.omniRoute) {
          provider = event.omniRoute;
          result = "";
          route?.(provider, !!event.repair);
        }
        const text = event.choices?.[0]?.delta?.content;
        if (text) {
          if (typeof text !== "string" || result.length + text.length > 20000)
            throw Error("Invalid model output.");
          result += text;
          progress(result);
        }
        if (Number.isSafeInteger(event.usage?.total_tokens))
          usage += event.usage.total_tokens;
      }
    }
    throw Error("Cloud stream interrupted. Retry the request.");
  } finally {
    // A transport closing after the terminal event cannot invalidate it.
    // Do not wait on cancellation of a tee while another reader is active.
    void reader.cancel().catch(() => {});
  }
}
