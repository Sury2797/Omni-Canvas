import type { Reply } from "./services";
import type { Design } from "./composition";
import type { Layout } from "./result-layout";
import type { Row } from "./services-search";
export type CanvasFrame = { design: Design; layout: Layout; rows?: Row[] };
export type Preview = (frame: CanvasFrame) => void;
type Frame =
  | { canvas: CanvasFrame }
  | { stage: string }
  | { result: Reply }
  | { error: string };
export function serviceStream(
  work: (progress: (s: string) => void, preview: Preview) => Promise<Reply>,
  failure: (e: unknown) => string,
) {
  let listening = true;
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      function send(frame: Frame) {
        if (listening)
          controller.enqueue(encoder.encode(JSON.stringify(frame) + "\n"));
      }
      try {
        const result = await work(
          (stage) => send({ stage }),
          (canvas) => send({ canvas }),
        );
        send({ result });
      } catch (e) {
        send({ error: failure(e) });
      } finally {
        if (listening) controller.close();
      }
    },
    // A disconnected reader cannot undo a submitted operation. Allow receipt reconciliation.
    cancel() {
      listening = false;
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
export async function readServiceStream(
  res: Response,
  progress: (s: string) => void,
  preview?: Preview,
) {
  const reader = res.body
    ?.pipeThrough(new TextDecoderStream("utf-8", { fatal: true }))
    .getReader();
  if (!reader) throw Error("Missing response. Check receipts before retrying.");
  let pending = "",
    reply: Reply | undefined;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      pending += value;
      if (pending.length > 8000000)
        throw Error("Response too large. Check receipts.");
      const frames = pending.split("\n");
      pending = frames.pop()!;
      for (const line of frames) {
        const frame: Frame = JSON.parse(line);
        if (reply) throw Error("Unexpected data after receipt.");
        if ("error" in frame) throw Error(frame.error);
        if ("stage" in frame) progress(frame.stage);
        else if ("canvas" in frame) preview?.(frame.canvas);
        else reply = frame.result;
      }
    }
    if (!reply || pending.trim())
      throw Error("Connection interrupted. Check receipts before retrying.");
    return reply;
  } finally {
    await reader.cancel().catch(() => {});
  }
}
