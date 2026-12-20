import { TorusKnotGeometry } from "three";
import { writeFile } from "node:fs/promises";
const geometry = new TorusKnotGeometry(1, 0.22, 120, 14, 2, 3);
const { position } = geometry.attributes;
const rows = [];
for (let i = 0; i < position.count; i++)
  rows.push(
    "v " +
      [position.getX(i), position.getY(i), position.getZ(i)]
        .map((n) => n.toFixed(5))
        .join(" "),
  );
const ids = geometry.index.array;
for (let i = 0; i < ids.length; i += 3)
  rows.push("f " + [ids[i] + 1, ids[i + 1] + 1, ids[i + 2] + 1].join(" "));
await writeFile("public/omni.obj", rows.join("\n") + "\n");
geometry.dispose();
