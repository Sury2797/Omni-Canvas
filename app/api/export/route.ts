import { product, air, rgbBytes } from "../../../lib/air";
import ExcelJS from "exceljs";
import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFPage,
  type PDFFont,
} from "pdf-lib";
import JSZip from "jszip";
import { z } from "zod";
import { safeURL } from "../../../lib/board";

export const runtime = "nodejs";
const schema = z
  .strictObject({
    format: z.enum(["xlsx", "pdf", "zip"]),
    source: z.string().max(2000),
    loaded: z.iso.datetime(),
    ids: z.array(z.uuid()).min(1).max(2000),
    columns: z.array(z.string().min(1).max(100)).min(1).max(50),
    values: z.array(z.array(z.string().max(32767)).max(50)).max(2000),
  })
  .refine(
    (d) =>
      d.values.length === d.ids.length &&
      new Set(d.ids).size === d.ids.length &&
      new Set(d.columns).size === d.columns.length &&
      d.values.every((row) => row.length === d.columns.length),
  );
type Snapshot = z.infer<typeof schema>;

async function excel(data: Snapshot) {
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet("Board", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  const headings = ["Record ID", ...data.columns];
  sheet.addRow(headings);
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF" + air().action.slice(1) },
  };
  headings.forEach(
    (key, index) =>
      (sheet.getColumn(index + 1).width =
        index === 0 ? 41 : Math.min(54, Math.max(19, key.length + 6))),
  );
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: data.values.length + 1, column: headings.length },
  };
  data.values.forEach((row, i) => {
    sheet.addRow([
      data.ids[i],
      ...row.map((value) => {
        const url = safeURL(value);
        // ExcelJS stores plain strings as text, even when the first character is "=".
        return url ? { text: value, hyperlink: url } : value;
      }),
    ]);
  });
  wb.addWorksheet("Source").addRows([
    ["Source", data.source],
    ["Loaded (UTC)", data.loaded],
  ]);
  const bytes = await wb.xlsx.writeBuffer();
  const restored = new ExcelJS.Workbook();
  await restored.xlsx.load(bytes);
  const rows = restored.worksheets[0];
  if (!rows.autoFilter || rows.rowCount !== data.ids.length + 1)
    throw Error("Workbook incomplete");
  for (const [i, values] of [
    headings,
    ...data.values.map((row, n) => [data.ids[n], ...row]),
  ].entries()) {
    for (const [j, value] of values.entries()) {
      const cell = rows.getCell(i + 1, j + 1);
      if (
        cell.formula ||
        cell.text !== value ||
        (i && j && safeURL(value) && cell.hyperlink !== safeURL(value))
      )
        throw Error("Workbook mismatch");
    }
  }
  return new Uint8Array(bytes);
}

async function pdf(data: Snapshot) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const supported = new Set(font.getCharacterSet());
  const title = product + "   /   Board export";
  doc.setTitle(title);
  doc.setCreator(product);
  doc.setSubject(data.ids.join(","));
  const color = (hex: string) => {
    const [r, g, b] = rgbBytes(hex);
    return rgb(r / 255, g / 255, b / 255);
  };
  const ink = color(air().ink),
    accent = color(air().link);
  let page: PDFPage;
  let y = 0;
  function nextPage() {
    page = doc.addPage([595, 842]);
    page.drawText(title, {
      x: 38,
      y: 792,
      size: 15,
      font: bold,
      color: accent,
    });
    page.drawText(String(doc.getPageCount()), {
      x: 530,
      y: 792,
      size: 11,
      font,
      color: ink,
    });
    page.drawLine({
      start: { x: 38, y: 779 },
      end: { x: 557, y: 779 },
      color: accent,
      thickness: 1,
    });
    y = 748;
  }
  function paragraph(text: string, face: PDFFont = font, size = 10) {
    let line = "",
      width = 0;
    function emit() {
      if (y < 47) nextPage();
      page.drawText(line, {
        x: 38,
        y,
        size,
        font: face,
        color: face === bold ? accent : ink,
      });
      y -= size + 5;
      line = "";
      width = 0;
    }
    const printable = Array.from(text.replace(/\s+/g, " "), (ch) =>
      supported.has(ch.codePointAt(0)!)
        ? ch
        : "[U+" + ch.codePointAt(0)!.toString(16).toUpperCase() + "]",
    ).join("");
    for (const word of printable.split(" ")) {
      if (line && width + face.widthOfTextAtSize(" " + word, size) > 515)
        emit();
      for (const c of (line ? " " : "") + word) {
        const cw = face.widthOfTextAtSize(c, size);
        if (width + cw > 515) emit();
        line += c;
        width += cw;
      }
    }
    if (line) emit();
  }
  nextPage();
  paragraph(
    data.ids.length + " records   /   " + data.loaded + "   /   " + data.source,
  );
  data.values.forEach((row, i) => {
    y -= 16;
    if (y < 95) nextPage();
    paragraph(i + 1 + "    " + data.ids[i], bold, 11);
    row.forEach((value, col) =>
      paragraph(data.columns[col] + "    " + (value || "—")),
    );
  });
  const bytes = await doc.save();
  const read = await PDFDocument.load(bytes);
  if (
    read.getPageCount() !== doc.getPageCount() ||
    read.getTitle() !== title ||
    read.getSubject() !== data.ids.join(",")
  )
    throw Error("PDF mismatch");
  return bytes;
}

async function bundle(data: Snapshot) {
  const zip = new JSZip();
  zip.file("board.xlsx", await excel(data));
  zip.file("board.pdf", await pdf(data));
  const manifest = JSON.stringify(
    {
      ids: data.ids,
      columns: data.columns,
      source: data.source,
      loaded: data.loaded,
      files: ["board.xlsx", "board.pdf"],
    },
    null,
    2,
  );
  zip.file("manifest.json", manifest);
  const bytes = await zip.generateAsync({ type: "uint8array" });
  const copy = await JSZip.loadAsync(bytes, { checkCRC32: true });
  if (
    !copy.file("board.xlsx") ||
    !copy.file("board.pdf") ||
    Object.keys(copy.files).length !== 3 ||
    (await copy.file("manifest.json")?.async("text")) !== manifest
  )
    throw Error("Archive mismatch");
  return bytes;
}

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("host") ?? new URL(req.url).host;
  if (!origin || ![new URL(req.url).protocol + "//" + host].includes(origin))
    return new Response("This export requires the same workspace origin.", {
      status: 403,
    });
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    return new Response("Send a board snapshot.", { status: 415 });
  const max = 1_500_000;
  if (Number(req.headers.get("content-length")) > max)
    return new Response("Export fewer rows.", { status: 413 });
  const text = await req.text();
  if (text.length > max)
    return new Response("Export fewer rows.", { status: 413 });
  let parsed;
  try {
    parsed = schema.safeParse(JSON.parse(text));
  } catch {
    return new Response("Check the export request.", { status: 400 });
  }
  if (!parsed.success)
    return new Response(
      "Check the selection and columns. Export up to 2,000 rows, 50 columns and 32,767 characters per cell.",
      { status: 400 },
    );
  const data = parsed.data;
  if (
    data.format !== "xlsx" &&
    (data.ids.length * data.columns.length > 6000 || text.length > 350000)
  )
    return new Response(
      "Select fewer fields or rows for the PDF, or use Excel.",
      { status: 413 },
    );
  try {
    const { format } = data;
    const bytes = await { xlsx: excel, pdf, zip: bundle }[format](data);
    const mime = {
      xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      pdf: "application/pdf",
      zip: "application/zip",
    };
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": mime[format],
        "Content-Disposition": 'attachment; filename="board.' + format + '"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Verified-Rows": String(data.ids.length),
      },
    });
  } catch {
    return new Response(
      "The file failed verification. Check for unsupported characters or try fewer columns.",
      { status: 422 },
    );
  }
}
