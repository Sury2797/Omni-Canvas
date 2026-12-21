import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const action = process.argv[2];
if (!["start", "build"].includes(action) || process.env.RENDER) {
  throw new Error("Use build:local or start:local on your own computer.");
}
const cli = fileURLToPath(import.meta.resolve("next/dist/bin/next"));
const args = action === "start" ? ["-H", "127.0.0.1", "-p", "3211"] : [];
const result = spawnSync(process.execPath, [cli, action, ...args], {
  stdio: "inherit",
  env: {
    ...process.env,
    OMNI_LOCAL_PREVIEW: "yes",
    NEXT_PUBLIC_OMNI_HOSTED: "no",
  },
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
