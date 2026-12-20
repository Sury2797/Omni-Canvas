// Preserve upstream bytes in the cache. Transform only the owned integration seams.
export function airBit(id, source) {
  if (!source.includes("createPortal")) return source;
  if (id === "WarmTooltip") {
    return source
      .replace(
        "import { createPortal }",
        "import {TooltipScope} from '../Air';\nimport { createPortal }",
      )
      .replace(
        /(\? createPortal\(\s*)(<motion.span)/,
        "$1<TooltipScope trigger={current.trigger}>$2",
      )
      .replace(
        /<\/motion.span>,(\s*)document.body/,
        "</motion.span></TooltipScope>,$1document.body",
      )
      .replace(
        "surfaceColor = 'light-dark(#fff, #252528)'",
        "surfaceColor = 'var(--surface)'",
      )
      .replace(
        "inkColor = 'light-dark(#18181b, #fafafa)'",
        "inkColor = 'var(--ink)'",
      );
  }
  const adapted = source.replace(
    /import \{ createPortal \} from ['"]react-dom['"]/,
    "import {scopedPortal as createPortal} from '../Air'",
  );
  if (source === adapted) throw Error("Review portal ownership in " + id);
  return adapted;
}
