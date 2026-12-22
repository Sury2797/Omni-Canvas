export async function collectCloud(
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
