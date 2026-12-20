import { setTimeout as wait } from "node:timers/promises";
import { localServices } from "../lib/services";

const worker = localServices();
console.log("OmniCanvas weekday monitor is running. Press Ctrl+C to pause.");
for (;;) {
  try {
    await worker.tick();
  } catch {
    console.error("Could not check scheduled work. Retrying in 30 seconds.");
  }
  await wait(30000);
}
