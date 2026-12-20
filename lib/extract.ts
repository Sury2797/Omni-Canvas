import { parse, type DefaultTreeAdapterMap as Tree } from "parse5";
import { safeURL } from "./board";
type Node = Tree["node"];
type Tag = Tree["element"];
const children = (n: Node) => ("childNodes" in n ? n.childNodes : []);
const tag = (n: Node): n is Tag => "tagName" in n;
const space = (v: string) => v.replace(/\s+/g, " ").trim();
function content(n: Node): string {
  if ("value" in n) return n.value;
  if (
    tag(n) &&
    [
      "script",
      "style",
      "noscript",
      "template",
      "svg",
      "iframe",
      "object",
    ].includes(n.tagName)
  )
    return "";
  return children(n).map(content).join(" ");
}
function elements(n: Node): Tag[] {
  const out: Tag[] = [],
    stack = [n];
  while (stack.length) {
    const current = stack.pop()!;
    if (tag(current)) out.push(current);
    if (stack.length + out.length > 40000)
      throw Error("Page too complex. Import a smaller section.");
    stack.push(...children(current).slice().reverse());
  }
  return out;
}
export function extract(html: string, source: string) {
  if (html.length > 1000000) throw Error("Limit each snapshot to 1 MB.");
  const doc = parse(html);
  const tags = elements(doc);
  const all = (name: string) => tags.filter((t) => t.tagName === name);
  const title = space(content(all("title")[0] || all("h1")[0] || doc)).slice(
    0,
    150,
  );
  const sections = tags
    .filter((n) => /^(h[1-4]|p|li|blockquote)$/.test(n.tagName))
    .map((n) => space(content(n)))
    .filter(Boolean)
    .slice(0, 350);
  const links = all("a")
    .flatMap((n) => {
      try {
        const href = n.attrs.find((a) => a.name === "href")?.value;
        if (!href || href.startsWith("#")) return [];
        const link = safeURL(new URL(href, safeURL(source)).href);
        if (!link || !link.startsWith("https:")) return [];
        return [
          { Source: source, Label: space(content(n)).slice(0, 180), URL: link },
        ];
      } catch {
        return [];
      }
    })
    .slice(0, 500);
  const tables = all("table")
    .slice(0, 10)
    .map((t) => {
      const rows = elements(t)
        .filter((n) => n.tagName === "tr")
        .map((row) =>
          children(row)
            .filter(tag)
            .filter((n) => ["th", "td"].includes(n.tagName))
            .map((c) => space(content(c)).slice(0, 1000)),
        );
      const header = rows.shift() || [];
      if (
        !header.length ||
        header.length > 46 ||
        rows.length > 2000 ||
        rows.some((r) => r.length !== header.length)
      )
        return [];
      return rows.map((row, i) => ({
        Source: source,
        Row: String(i + 2),
        ...Object.fromEntries(
          row.map((v, j) => [j + 1 + " · " + header[j].slice(0, 76), v]),
        ),
      }));
    });
  return {
    source,
    title,
    sections,
    links,
    tables,
    checked: new Date().toISOString(),
  };
}
export function destination(raw: string) {
  const url = new URL(raw);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    !/^([a-z\d-]+\.)+[a-z]{2,}$/i.test(url.hostname) ||
    /\.(local|internal|localhost|home|lan)$/i.test(url.hostname)
  )
    throw Error(
      "Use a public HTTPS address without credentials or custom ports.",
    );
  return url.href;
}
export async function retrieve(raw: string, signal: AbortSignal) {
  const url = destination(raw);
  const res = await fetch(url, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
  });
  if (!res.ok) throw Error("HTTP " + res.status);
  if (!res.headers.get("content-type")?.includes("text/html") || !res.body)
    throw Error("Expected an HTML page.");
  const reader = res.body.getReader();
  let html = "",
    count = 0;
  const decoder = new TextDecoder();
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    count += chunk.value.byteLength;
    if (count > 1000000) {
      await reader.cancel();
      throw Error("Snapshot over 1 MB.");
    }
    html += decoder.decode(chunk.value, { stream: true });
  }
  return extract(html + decoder.decode(), url);
}
