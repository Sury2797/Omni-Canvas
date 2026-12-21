import { guest } from "./guest";
import { get, update, set } from "idb-keyval";
import type { Calculation } from "./local";
export const kinds = [
  "calculator",
  "note",
  "checklist",
  "form",
  "responses",
  "table",
  "inventory",
  "chart",
  "jobs",
  "research",
  "monid",
  "room",
  "remote",
  "studio",
  "scene",
  "generated",
  "files",
  "developer",
  "mail",
  "pages",
] as const;
export type Kind = (typeof kinds)[number];
export type Data = Record<string, unknown>;
export type Item = {
  id: string;
  title: string;
  kind: Kind;
  x: number;
  y: number;
  w: number;
  h: number;
  rev: number;
  data: Data;
  source?: string;
  locked?: boolean;
  theme?: string;
  group?: string;
};
export type Tab = {
  fitItem?: string;
  id: string;
  title: string;
  items: Item[];
  selected: string[];
  x: number;
  y: number;
  z: number;
  draft: string;
  answer?: string;
  clarification?: {request:string;question:string;options:string[];target?:string;revision?:number};
  retryText?: string;
  context?: {request:string;reply:string};
  calc?: Calculation;
};
export type Project = {
  version: 1;
  id: string;
  rev: number;
  name: string;
  tabs: Tab[];
  active: string;
  theme: string;
  model: string;
  compact: boolean;
  memory: string;
  activity: string[];
  closed?: Tab;
};
export const uid = () => crypto.randomUUID();
export const tab = (n: number): Tab => ({
  id: uid(),
  title: "Canvas " + n,
  items: [],
  selected: [],
  x: 0,
  y: 0,
  z: 1,
  draft: "",
});
export function empty(): Project {
  const t = tab(1);
  return {
    version: 1,
    id: uid(),
    rev: 0,
    name: "My workspace",
    active: t.id,
    tabs: [t],
    theme: typeof matchMedia==="function" && matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark",
    model: process.env.NEXT_PUBLIC_OMNI_AUTO==="yes"?"Auto cloud":"Local",
    compact: false,
    memory: "",
    activity: [],
  };
}
export const active = (p: Project) => p.tabs.find((t) => t.id === p.active)!;
export const selected = (t: Tab) =>
  t.items.find((i) => i.id === t.selected.at(-1));
export const limits: Record<Kind, [string, number, number]> = {
  mail: ["Mail drafts", 550, 560],
  pages: ["Page reader", 590, 525],
  calculator: ["Calculator", 388, 300],
  note: ["Note", 416, 332],
  checklist: ["Checklist", 420, 400],
  form: ["Form", 480, 530],
  responses: ["Responses", 580, 450],
  table: ["Data table", 790, 550],
  inventory: ["Inventory", 790, 550],
  chart: ["Linked chart", 490, 400],
  jobs: ["Job search", 610, 500],
  research: ["Research", 610, 500],
  monid: ["Monid tools", 610, 500],
  room: ["Listening room", 530, 580],
  remote: ["Linked remote", 325, 240],
  studio: ["Design studio", 600, 560],
  scene: ["Simulation", 610, 515],
  generated: ["Custom tool", 490, 500],
  files: ["Files", 540, 450],
  developer: ["Developer tools", 570, 495],
};
export function makeItem(
  t: Tab,
  kind: Kind,
  data: Data,
  source?: string,
  title?: string,
): Item {
  const [label, w, h] = limits[kind],
    width = window.innerWidth,
    height = window.innerHeight;
  const cw = Math.min(w, Math.max(width - 28, 288)),
    ch = Math.min(h, Math.max(height - 236, 250));
  const x = Math.round((width / 2 - t.x) / t.z - cw / 2),
    y = Math.round(((height - 174) / 2 - t.y) / t.z - ch / 2);
  const item = {
    id: uid(),
    kind,
    x,
    y,
    w: cw,
    h: ch,
    rev: 1,
    title: title || label,
    data,
    source,
  };
  for (const other of [...t.items].sort((a, b) => a.x - b.x)) {
    if (
      item.x + cw + 22 > other.x &&
      item.x < other.x + other.w + 22 &&
      y + ch + 22 > other.y &&
      y < other.y + other.h + 22
    )
      item.x = other.x + other.w + 32;
  }
  return item;
}
// A navigation can abort an outstanding IndexedDB transaction. Journal only
// unacknowledged edits in this tab and reconcile atomically on the next load.
type Stored = Project & { writer?: string };
const journalKey = "omni.pending.v1";
const pending = new Map<number, Stored>();
let writer: string | undefined;
let originWriter: string | undefined;
function journal() {
  const edits = Array.from(pending.values());
  if (!edits.length) return;
  try {
    sessionStorage.setItem(
      journalKey,
      JSON.stringify({
        originWriter,
        base: edits[0].rev - 1,
        latest: edits.at(-1),
      }),
    );
  } catch {
    // Storage quotas can prevent the fallback. IndexedDB remains authoritative.
  }
}
export async function loadProject(): Promise<Project> {
 if(!guest.active && process.env.NEXT_PUBLIC_OMNI_HOSTED==="yes")return (await import("./host")).load()
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(journalKey);
  } catch {}
  let recovery: { originWriter?: string; base: number; latest: Stored } | null = null;
  if (raw) {
    try {
      recovery = JSON.parse(raw);
    } catch {
      // A truncated pagehide snapshot must not block the durable workspace.
      try {
        sessionStorage.setItem(journalKey + ".damaged", raw);
        sessionStorage.removeItem(journalKey);
      } catch {}
    }
  }
  if (recovery) {
    const { base, latest, originWriter: initial } = recovery;
    if (
      latest?.version === 1 &&
      Array.isArray(latest.tabs) &&
      latest.tabs.some((t) => t?.id === latest.active) &&
      latest.tabs.every((t) => Array.isArray(t?.items) && Array.isArray(t?.selected)) &&
      latest.writer &&
      Number.isSafeInteger(base) &&
      base >= 0 &&
      latest.rev > base
    ) {
      let conflict = false;
      await update<Stored | undefined>("omni.v1", (old) => {
        if (!old) return base === 0 ? latest : undefined;
        if (
          old.id === latest.id &&
          ((old.rev === base && old.writer === initial) ||
            (old.writer === latest.writer && old.rev < latest.rev))
        )
          return latest;
        conflict = old.id !== latest.id || old.writer !== latest.writer;
        return old;
      });
      if (conflict)
        await set(
          "conflict." + latest.id + "." + latest.rev + "." + latest.writer,
          latest,
        );
    }
    sessionStorage.removeItem(journalKey);
  }
  const stored = await get<Stored>("omni.v1");
  originWriter = stored?.writer;
  return stored ?? empty();
}
export async function saveProject(p: Project, previous: number) {
 if(!guest.active && process.env.NEXT_PUBLIC_OMNI_HOSTED==="yes")return (await import("./host")).save(p,previous)
  const next = { ...p, writer: (writer ??= uid()) };
  if (!pending.size) window.addEventListener("pagehide", journal);
  pending.set(next.rev, next);
  try {
    await persist(next, previous);
  } finally {
    pending.delete(next.rev);
    if (!pending.size) window.removeEventListener("pagehide", journal);
  }
}
async function persist(p: Stored, previous: number) {
  let conflict = false;
  await update<Stored>("omni.v1", (old) => {
    if (
      old &&
      (old.id !== p.id ||
        old.rev !== previous ||
        (old.writer !== originWriter && old.writer !== p.writer))
    ) {
      conflict = true;
      return old;
    }
    return p;
  });
  if (conflict) {
    await set("conflict." + p.id + "." + p.rev, p);
    throw Error(
      "Another window saved changes. Download your copy before reloading.",
    );
  }
}
export function download(filename: string, content: Blob | string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    typeof content === "string"
      ? new Blob([content], { type: "text/plain;charset=utf-8" })
      : content,
  );
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000);
}
