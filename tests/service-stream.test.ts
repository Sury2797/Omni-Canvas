import test from "node:test";
import assert from "node:assert/strict";
import { readServiceStream, serviceStream } from "../lib/service-stream";
test("service stages precede the result and survive byte fragmentation", async () => {
  const messages: string[] = [];
  let finish!: () => void;
  const wait = new Promise<void>((r) => (finish = r));
  const res = serviceStream(
    async (stage) => {
      stage("Monid · 检查");
      await wait;
      return { tools: [] };
    },
    () => "Failed",
  );
  const fragmented = res.body!.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(b, c) {
        for (const v of b) c.enqueue(Uint8Array.of(v));
      },
    }),
  );
  const reading = readServiceStream(new Response(fragmented), (s) => {
    messages.push(s);
    finish();
  });
  assert.deepEqual(await reading, { tools: [] });
  assert.deepEqual(messages, ["Monid · 检查"]);
});
test("partial, failed and duplicate results never commit", async () => {
  for (const data of [
    '{"stage":"Checking"}\n',
    '{"result":{}}\n{"result":{}}\n',
    '{"result":{}',
    '{"error":"Failed"}\n',
  ]) {
    await assert.rejects(readServiceStream(new Response(data), () => {}));
  }
});
