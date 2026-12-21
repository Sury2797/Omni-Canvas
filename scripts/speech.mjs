import { copyFileSync, mkdirSync } from "node:fs";
// Serve the pinned browser runtime from this origin. No JS CDN or server inference.
mkdirSync("public/speech", { recursive: true });
copyFileSync(
  "node_modules/@huggingface/transformers/LICENSE",
  "public/speech/Transformers-LICENSE.txt",
);
for (const asset of [
  "transformers.min.js",
  "ort-wasm-simd-threaded.jsep.mjs",
  "ort-wasm-simd-threaded.jsep.wasm",
]) {
  copyFileSync(
    "node_modules/@huggingface/transformers/dist/" + asset,
    "public/speech/" + asset,
  );
}
