import data from "@iconify-json/lucide/icons.json";
import { symbolNames } from "../lib/context-icon";

// Server component. Only the symbols used by Air go into the document.
const paths: Record<string, { body: string }> = data.icons;
const aliases: Record<string, { parent: string }> = data.aliases;

export function IconSymbols() {
  return (
    <svg
      width="0"
      height="0"
      aria-hidden="true"
      focusable="false"
      style={{ position: "absolute" }}
    >
      <defs>
        {symbolNames.map((name) => {
          const icon = paths[name] ?? paths[aliases[name]?.parent];
          if (!icon) throw new Error("Missing Lucide icon " + name);
          // Only pinned package paths are accepted here, never generated SVG.
          return (
            <symbol
              key={name}
              id={"air-icon-" + name}
              viewBox="0 0 24 24"
              dangerouslySetInnerHTML={{ __html: icon.body.replace('stroke-width="2"', 'stroke-width="1.8"') }}
            />
          );
        })}
      </defs>
    </svg>
  );
}
