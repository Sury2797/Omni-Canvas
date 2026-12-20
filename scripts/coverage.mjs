import { readFileSync, writeFileSync, existsSync } from "node:fs";
import assert from "node:assert/strict";
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const { rows } = read("scripts/bits-lock.json");
const smoke = read("../qa/bits-smoke.json");
const effects = JSON.parse(
  readFileSync("lib/effects.ts", "utf8")
    .split("effects=")[1]
    .split(" as const")[0],
);
const entries = rows.map(({ id, category, flags, sha256 }) => {
  const usage =
    effects[id] ||
    (["Folder", "Counter", "AnimatedList"].includes(id)
      ? "export drawer" : ["PromptBar","StatusMark","LatticeLoader","CallChip","ThoughtLine","SignalOrb","RefineFrame","WarmTooltip","ContextMeter","SwipeToast"].includes(id) ? "workspace and services"
      : null);
  assert.equal(existsSync("components/bits/" + id + ".tsx"), !!usage, id);
  const next = usage
    ? usage === "export drawer"
      ? "Check saved export replay"
      : "Check visual fidelity, keyboard and reduced motion"
    : flags.length
      ? "Review flagged source and remove unapproved external resources or actions"
      : /Image|Card|Glass|Peel|Lens|Model|Photo|Paper|Grid|Gallery|Mosaic|Warp|Posters/.test(
            id,
          )
        ? "Bind authorized local media and verify resource cleanup"
        : "Implement typed data and event bindings for a workspace task";
  return {
    id,
    category,
    sha256,
    usage,
    flags,
    smoke: smoke[id] === true ? "passed" : smoke[id] ? "failed" : "unmeasured",
    next,
  };
});
assert.equal(new Set(entries.map((x) => x.id)).size, rows.length);
const summary = {
  indexed: entries.length,
  installed: entries.filter((x) => x.usage).length,
  named: Object.keys(effects).length,
  passed: entries.filter((x) => x.smoke === "passed").length,
};
writeFileSync(
  "scripts/bits-coverage.json",
  JSON.stringify(
    {
      summary,
      method:
        "Chrome mount, child bounds, pointer dispatch and Undo. Does not prove visual or behavioral correctness.",
      entries,
    },
    null,
    2,
  ) + "\n",
);
console.log(summary);
