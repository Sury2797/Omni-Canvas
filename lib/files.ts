import Papa from "papaparse";
export function allowed(name: string) {
  return (
    /[.](pdf|txt|md|csv|xlsx|docx|pptx|png|jpe?g|webp|mp3|wav|mp4|vtt|srt)$/i.test(
      name,
    ) &&
    !/(?:credential|password|secret|token|[.]env|private.?key|id_rsa|[_-]key\b)/i.test(
      name,
    )
  );
}
export async function fingerprint(bytes: ArrayBuffer) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(hash, (v) => v.toString(16).padStart(2, "0")).join("");
}
export function pageRange(input: string, total: number) {
  if (total > 300 || !total) throw Error("Choose a PDF with 1 to 300 pages.");
  if (!input.trim()) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set<number>();
  for (const fragment of input.split(",")) {
    const m = fragment.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m || +m[1] < 1 || +m[1] > +(m[2] || m[1]) || +(m[2] || m[1]) > total)
      throw Error("Check page numbers. This document has " + total + " pages.");
    for (let p = +m[1]; p <= +(m[2] || m[1]); p++) pages.add(p);
  }
  return [...pages];
}
type Entry = { name: string; bytes: ArrayBuffer };
export async function archive(entries: Entry[]) {
  const { default: Zip } = await import("jszip");
  const zip = new Zip();
  for (const entry of entries) {
    if (
      !allowed(entry.name) ||
      /[\\/:]/.test(entry.name) ||
      zip.file(entry.name)
    )
      throw Error("Check filenames and exclusions.");
    zip.file(entry.name, entry.bytes);
  }
  const output = await zip.generateAsync({ type: "arraybuffer" });
  const check = await Zip.loadAsync(output, { checkCRC32: true });
  if (
    Object.keys(check.files).length !== entries.length ||
    entries.some((f) => !check.file(f.name))
  )
    throw Error("Archive did not match the selection.");
  return new Blob([output], { type: "application/zip" });
}
export async function splitPDF(
  bytes: ArrayBuffer,
  input: string,
  prefix: string,
) {
  const { PDFDocument } = await import("pdf-lib");
  const src = await PDFDocument.load(bytes);
  const entries = [];
  let size = 0;
  for (const page of pageRange(input, src.getPageCount())) {
    const single = await PDFDocument.create();
    const [copy] = await single.copyPages(src, [page - 1]);
    single.addPage(copy);
    const file = await single.save();
    if ((size += file.length) > 50000000)
      throw Error("Select fewer pages. Output exceeds 50 MB.");
    const check = await PDFDocument.load(file);
    if (
      check.getPageCount() !== 1 ||
      check.getPage(0).getWidth() !== src.getPage(page - 1).getWidth()
    )
      throw Error("Unable to verify page " + page);
    entries.push({
      name:
        (prefix.replace(/[^\w-]/g, "").slice(0, 48) || "page") +
        "-" +
        String(page).padStart(3, "0") +
        ".pdf",
      bytes: Uint8Array.from(file).buffer,
    });
  }
  return { count: entries.length, file: await archive(entries) };
}
export function combine(inputs: { name: string; text: string }[]) {
  const headings = new Set<string>();
  const records: Record<string, string>[] = [];
  const report = [];
  for (const { name, text } of inputs) {
    const { data, errors } = Papa.parse<string[]>(text, {
      skipEmptyLines: "greedy",
      delimiter: ",",
    });
    if (errors.length || !data.length) throw Error("Cannot parse " + name);
    const header = data.shift()!.map((k) => k.trim());
    if (
      header.some(
        (k) =>
          !k ||
          k.length > 90 ||
          Object.hasOwn(Object.prototype, k) ||
          ["Source file", "Source row", "prototype"].includes(k),
      ) ||
      new Set(header).size !== header.length
    )
      throw Error("Duplicate, reserved or empty heading in " + name);
    header.forEach((h) => headings.add(h));
    if (headings.size > 48 || records.length + data.length > 2000)
      throw Error("Select at most 2,000 rows and 48 distinct fields.");
    for (const [i, row] of data.entries()) {
      if (row.length !== header.length)
        throw Error("Column conflict in " + name + ", record " + (i + 2));
      records.push({
        "Source file": name,
        "Source row": String(i + 2),
        ...Object.fromEntries(header.map((h, j) => [h, row[j]])),
      });
    }
    report.push({ name, header, count: data.length });
  }
  return {
    records,
    report: report.map((f) => ({
      ...f,
      missing: [...headings].filter((h) => !f.header.includes(h)),
    })),
  };
}
export function compareText(before: string, after: string) {
  const paragraphs = (s: string) =>
    s
      .trim()
      .split(/\r?\n\s*\r?\n/)
      .map((s) => s.replace(/\s+/g, " ").trim());
  const a = paragraphs(before),
    b = paragraphs(after);
  const count = Math.max(a.length, b.length);
  if (count > 2000) throw Error("Select a smaller excerpt.");
  return Array.from({ length: count }, (_, i) => ({
    Paragraph: String(i + 1),
    Before: a[i] || "",
    After: b[i] || "",
    Change: !a[i] ? "Added" : !b[i] ? "Removed" : "Changed",
  })).filter((r) => r.Before !== r.After);
}
