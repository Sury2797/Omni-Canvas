import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { POST } from "../app/api/export/route";
import { makeBoard, exportSnapshot } from "../lib/board";

function request(value: unknown, origin = "http://localhost:3210") {
  return new Request("http://localhost:3210/api/export", {
    method: "POST",
    headers: { "Content-Type": "application/json", origin },
    body: JSON.stringify(value),
  });
}
test("export reopens selected records in order, with inert formulas and valid links", async () => {
  const board = makeBoard(
    [
      { Name: "skip", URL: "", Memo: "" },
      {
        Name: "=1+1",
        URL: "https://example.org/one",
        Memo: "long ".repeat(550),
      },
      { Name: "Final", URL: "javascript:void(0)", Memo: "é" },
    ],
    "Sample",
    "table",
  );
  board.selected = board.rows.slice(1).map((r) => r.id);
  const snapshot = exportSnapshot(board);
  const response = await POST(request({ ...snapshot, format: "zip" }));
  assert.equal(response.status, 200);
  const archive = await JSZip.loadAsync(await response.arrayBuffer(), {
    checkCRC32: true,
  });
  assert.deepEqual(Object.keys(archive.files).sort(), [
    "board.pdf",
    "board.xlsx",
    "manifest.json",
  ]);
  assert.deepEqual(
    JSON.parse(await archive.file("manifest.json")!.async("text")).ids,
    board.selected,
  );
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await archive.file("board.xlsx")!.async("arraybuffer"));
  const sheet = wb.worksheets[0];
  assert.equal(sheet.rowCount, 3);
  assert.deepEqual(
    [sheet.getCell("A2").value, sheet.getCell("A3").value],
    board.selected,
  );
  assert.equal(sheet.getCell("B2").value, "=1+1");
  assert.equal(sheet.getCell("B2").formula, undefined);
  assert.equal(sheet.getCell("C2").hyperlink, "https://example.org/one");
  assert.ok(!sheet.getCell("C3").hyperlink);
  const pdf = await PDFDocument.load(
    await archive.file("board.pdf")!.async("arraybuffer"),
  );
  assert.ok(pdf.getPageCount() >= 1);
  assert.equal(pdf.getSubject(), board.selected.join(","));
});
test("export rejects cross-origin, duplicate IDs, unapproved data and misaligned columns", async () => {
  const data = {
    ...exportSnapshot(
      makeBoard([{ Name: "A" }, { Name: "B" }], "Example", "table"),
    ),
    format: "pdf",
  };
  assert.equal(
    (await POST(request(data, "https://other.example"))).status,
    403,
  );
  for (const malformed of [
    { ...data, ids: [data.ids[0], data.ids[0]] },
    { ...data, cv: "private" },
    { ...data, columns: ["Name", "Other"] },
  ]) {
    assert.equal((await POST(request(malformed))).status, 400);
  }
});
