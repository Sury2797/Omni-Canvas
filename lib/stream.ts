import { openAIAdapter } from "@openuidev/react-headless";
export async function collect(
  response: Response,
  signal: AbortSignal,
  progress: (partial: string) => void,
) {
  if (!response.ok || !response.body)
    throw Error("Model unavailable. Switch to Local or check Ollama.");
  let result = "",
    buffer = "",
    done = false,
    usage = 0;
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
          if (!l.startsWith("data:")) continue;
          const data = l.slice(5).trim();
          if (done) throw Error("Unexpected data after completion.");
          controller.enqueue(encoder.encode("data: " + data + "\n\n"));
          if (data === "[DONE]") {
            done = true;
            continue;
          }
          const part = JSON.parse(data);
          if (part.error || part.choices?.[0]?.finish_reason === "length")
            throw Error("Generation incomplete.");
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
  return { code: result.trim(), usage };
}
