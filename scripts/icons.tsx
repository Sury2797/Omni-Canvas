import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { writeFile } from "node:fs/promises";
import { InfinityMark } from "../components/InfinityMark";
import { air } from "../lib/air";
async function build() {
  const mark = renderToStaticMarkup(<InfinityMark />);
  const tiny = renderToStaticMarkup(<InfinityMark small />).replace(
    "-2 -2 104 60",
    "-2 -24 104 104",
  );
  await writeFile("app/icon.svg", tiny);
  await writeFile("public/ribbon.svg", mark);
  await writeFile(
    "public/ribbon-mono.svg",
    renderToStaticMarkup(<InfinityMark mono />),
  );
  for (const size of [16, 32, 180, 192, 512]) {
    const svg =
      size < 100
        ? tiny
        : '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" fill="' +
          air().canvas +
          '"/>' +
          mark.replace(
            "<svg ",
            '<svg x="64" y="144" width="384" height="224" ',
          ) +
          "</svg>";
    await sharp(Buffer.from(svg), { density: 300 })
      .resize(size, size)
      .png()
      .toFile(
        size === 180 ? "app/apple-icon.png" : "public/air-" + size + ".png",
      );
  }
}
void build();
