import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
mkdirSync("../qa/evidence", { recursive: true });
const origin = process.env.BASE_URL || "http://127.0.0.1:3210";
const commands = [
  ...[
    "workspace",
    "generative",
    "composition",
    "shell",
    "recovery",
    "flows",
    "tools",
    "roundtrip",
    "board-modes",
    "captions",
    "compare",
  ].map((name) => ["tests/" + name + ".mjs"]),
  [
    "--import",
    "tsx",
    "--test",
    "--test-concurrency=1",
    "tests/board.browser.test.ts",
    "tests/room.browser.test.ts",
  ],
];
let failures = 0;
for (const args of commands) {
  const test = spawnSync(process.execPath, args, {
    stdio: "inherit",
    env: {
      ...process.env,
      BASE_URL: origin,
      OMNI_LIVE_FREE: "0",
      OMNI_ROOM_TEST: origin,
      BOARD_BROWSER: "1",
    },
  });
  if (test.status !== 0) {
    failures++;
    console.error("Failed", args.join(" "));
  }
}
process.exitCode = failures ? 1 : 0;
