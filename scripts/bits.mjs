import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const revision = "14b5503e0fe85fa507300b71ca108facbaeb1932",
  stage = "../qa/bits/";
await mkdir(stage, { recursive: true });
const get = async (url) =>
  (
    await promisify(execFile)(
      "curl.exe",
      ["-fsSL", "--max-time", "28", "--retry", "2", url],
      { maxBuffer: 3000000 },
    )
  ).stdout;
const index = await get("https://reactbits.dev/llms.txt");
let category;
const items = new Map();
for (const line of index.split("\n")) {
  if (line.startsWith("## ")) category = line.slice(3).trim();
  if (category === "React Bits Pro") break;
  const id = line.match(/CLI: .([A-Za-z0-9]+).\./)?.[1];
  if (id) items.set(id, { id, category, variant: "TS-TW" });
}
if (!items.size) throw Error("Index format changed");
const queue = [...items.values()];
await Promise.all(
  Array.from({ length: 6 }, async () => {
    while (queue.length) {
      const row = queue.shift(),
        name = row.id + "-" + row.variant,
        file = stage + name + ".json";
      try {
        const data = await readFile(file, "utf8").catch(() =>
          get(
            "https://raw.githubusercontent.com/DavidHDev/react-bits/" +
              revision +
              "/public/r/" +
              name +
              ".json",
          ),
        );
        const entry = JSON.parse(data);
        if (entry.name !== name || !entry.files.length)
          throw Error("Unexpected registry entry");
        row.sha256 = createHash("sha256").update(data).digest("hex");
        row.dependencies = entry.dependencies || [];
        row.files = entry.files.map((f) => f.path);
        row.flags = entry.files.flatMap(
          (f) =>
            f.content.match(
              /dangerouslySetInnerHTML|eval\(|new Function|fetch\(|https?:\/\/(?!www.w3.org)|window.open|localStorage/g,
            ) || [],
        );
        await writeFile(file, data);
      } catch {
        row.error = "Check registry identifier against pinned revision";
      }
    }
  }),
);
const rows = [...items.values()];
await writeFile(
  "scripts/bits-lock.json",
  JSON.stringify(
    { revision, checked: new Date().toISOString(), rows },
    null,
    2,
  ),
);
console.log(
  rows.length,
  rows.filter((r) => r.error).map((r) => r.id),
  [...new Set(rows.flatMap((r) => r.dependencies || []))],
);
