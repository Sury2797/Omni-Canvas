import { test } from "node:test";
import assert from "node:assert/strict";
import { makeBoard } from "../lib/board";
import { bindLens, summarize } from "../lib/lens";
import { applyControls, compose, program } from "../lib/composition";
import { generateLenses } from "../lib/generate-lenses";
import { readServiceStream, serviceStream } from "../lib/service-stream";
const rows = [
  { channel: "A", views: "20", likes: "2" },
  { channel: "A", views: "10", likes: "4" },
  { channel: "B", views: "0", likes: "2" },
];
const board = makeBoard(rows, "Monid", "table");
const spec = {
  title: "Audience response",
  group: "channel",
  measures: [
    { op: "ratio", field: "likes", by: "views" },
    { op: "sum", field: "views", display: "bar" },
    { op: "count" },
  ],
};
test("computed controls bind to returned fields, group ratios use paired observations and guard zero", () => {
  const bound = bindLens(board, spec)!;
  assert.deepEqual(
    summarize(board.rows, bound).map((g) => g.values),
    [
      [20, 30, 2],
      [undefined, 0, 1],
    ],
  );
  const blocks = compose(board, "Gallery", [{ kind: "Lens", spec }]);
  assert.match(program(blocks), /DataLens\(0\)/);
  assert.equal(applyControls(board.rows, blocks, { 0: "A" }).length, 2);
  assert.equal(bindLens(board, { ...spec, group: "missing" }), undefined);
  assert.equal(bindLens(board, { ...spec, script: "..." }), undefined);
  assert.equal(
    bindLens(board, { ...spec, measures: [{ op: "sum", field: "channel" }] }),
    undefined,
  );
});
test("verified data and generated controls stream before the final receipt without sending row values to AI", async (t) => {
  const original = { ...process.env };
  t.after(() => {
    process.env = original;
  });
  Object.assign(process.env, {
    GROQ_API_KEY: "fixture",
    GROQ_FREE_ONLY: "yes",
  });
  let finish!: () => void;
  const wait = new Promise<void>((r) => (finish = r));
  let calls = 0;
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: unknown, options: RequestInit) => {
      calls++;
      assert.ok(!String(options.body).includes('\\\"20\\\"'));
      const bytes = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          for (const content of [
            '{"bad":true}\n',
            JSON.stringify(spec).slice(0, 23),
            JSON.stringify(spec).slice(23) + "\n",
          ]) {
            controller.enqueue(
              bytes.encode(
                "data: " +
                  JSON.stringify({ choices: [{ delta: { content } }] }) +
                  "\n\n",
              ),
            );
          }
          await wait;
          controller.enqueue(bytes.encode("data: [DONE]\n\n"));
          controller.close();
        },
      });
      return new Response(stream);
    },
  );
  const events: string[] = [];
  const res = serviceStream(
    async (_, preview) => {
      preview({ rows, layout: "Gallery", design: [{ kind: "Gallery" }] });
      await generateLenses(
        board,
        "Find videos",
        AbortSignal.timeout(2500),
        (lens) =>
          preview({
            layout: "Gallery",
            design: [{ kind: "Lens", spec: lens }],
          }),
      );
      return { tools: [] };
    },
    () => "failed",
  );
  await readServiceStream(
    res,
    () => {},
    (frame) => {
      events.push(frame.design[0].kind);
      if (frame.design[0].spec) finish();
    },
  );
  assert.deepEqual(events, ["Gallery", "Lens"]);
  assert.equal(calls, 1);
});
