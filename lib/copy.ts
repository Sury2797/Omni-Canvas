import { uid, type Project, type Item, type Tab, type Data } from "./workspace";
export function privateCopy(data: Data) {
  const copy = structuredClone(data);
  for (const key of ["token", "expires", "released"]) delete copy[key];
  return copy;
}
export function duplicateTab(t: Tab) {
  const ids = new Map(t.items.map((i) => [i.id, uid()]));
  return {
    ...t,
    id: uid(),
    title: t.title + " copy",
    selected: [],
    items: t.items.map((i) => ({
      ...i,
      data: privateCopy(i.data),
      id: ids.get(i.id)!,
      source: ids.get(i.source || ""),
      title: i.title + " copy",
    })),
  };
}
export function restoreViews(current: Project, saved: Project) {
  if (current.id !== saved.id || saved.version !== 1)
    throw Error("Restore point belongs to another workspace.");
  const all = new Map(
    current.tabs.flatMap((t) => t.items.map((i) => [i.id, i] as const)),
  );
  function reconcile(i: Item) {
    if (i.kind !== "form" && i.kind !== "generated") return i;
    const live = all.get(i.id)?.data;
    return {
      ...i,
      data: {
        ...i.data,
        token: live?.token,
        expires: live?.expires,
        released: live?.released,
      },
    };
  }
  return {
    ...current,
    tabs: saved.tabs.map((t) => ({ ...t, items: t.items.map(reconcile) })),
    active: saved.active,
    closed: saved.closed,
  };
}
export function projectExport(p: Project) {
  const clean = (t: Tab) => ({
    ...t,
    items: t.items.map((i) => ({ ...i, data: privateCopy(i.data) })),
  });
  return JSON.stringify({
    ...p,
    tabs: p.tabs.map(clean),
    closed: p.closed && clean(p.closed),
  });
}
