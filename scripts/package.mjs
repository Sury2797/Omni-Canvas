import JSZip from "jszip";
import { readdir, readFile, mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
const zip = new JSZip();
const files = [
  "README.md","ReactBits-LICENSE.md",
  "package.json",
  "package-lock.json",
  ".env.example",
  ".gitignore",
  "next.config.ts",
  "tsconfig.json",
  "postcss.config.mjs",
  "eslint.config.mjs",
];
async function scan(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = dir + "/" + entry.name;
    assert.ok(!entry.isSymbolicLink() && !entry.name.startsWith("."), path);
    if (entry.isDirectory()) await scan(path);
    else {
      assert.match(path, /\.(tsx?|css|mjs|svg|ico|png|woff2|json|obj)$/);
      files.push(path);
    }
  }
}
for (const dir of ["app", "components", "lib", "tests", "scripts", "public"])
  await scan(dir);
for (const path of files.sort()) {
  const bytes = await readFile(path);
  assert.ok(!bytes.includes(Buffer.from("C:\\Users\\ADMIN")), path);
  zip.file(path, bytes, {
    createFolders: false,
    date: new Date("2026-12-20T00:00:00Z"),
  });
}
const bytes = await zip.generateAsync({
  type: "nodebuffer",
  compression: "DEFLATE",
});
const verified = await JSZip.loadAsync(bytes, { checkCRC32: true });
assert.deepEqual(Object.keys(verified.files).sort(), files);
await mkdir("../release", { recursive: true });
await writeFile("../release/OMNI-source.zip", bytes);
console.log(
  files.length,
  bytes.length,
  createHash("sha256").update(bytes).digest("hex"),
);
