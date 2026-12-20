import test from "node:test";
import assert from "node:assert/strict";
import {
  combine,
  compareText,
  fingerprint,
  allowed,
  splitPDF,
  pageRange,
  archive,
} from "../lib/files";
import { PDFDocument } from "pdf-lib";
import Zip from "jszip";
test("pack only reviewed files, detect exact duplicates and re-open chosen pages", async () => {
  for (const n of [
    ".env",
    "tokens.txt",
    "private_key.pdf",
    "key.pem",
    "credentials.csv",
  ])
    assert.equal(allowed(n), false);
  const bytes = Uint8Array.of(1, 2).buffer;
  assert.equal(await fingerprint(bytes), await fingerprint(bytes.slice(0)));
  assert.notEqual(
    await fingerprint(bytes),
    await fingerprint(Uint8Array.of(3).buffer),
  );
  await assert.rejects(archive([{ name: "../x.txt", bytes }]));
  assert.throws(() => pageRange("3-4", 3));
  const src = await PDFDocument.create();
  for (const w of [310, 320, 330, 340]) src.addPage([w, 400]);
  const { file, count } = await splitPDF(
    Uint8Array.from(await src.save()).buffer,
    "1,3-4,3",
    "invoice",
  );
  assert.equal(count, 3);
  const zip = await Zip.loadAsync(await file.arrayBuffer());
  assert.deepEqual(Object.keys(zip.files), [
    "invoice-001.pdf",
    "invoice-003.pdf",
    "invoice-004.pdf",
  ]);
  for (const p of [1, 3, 4]) {
    const doc = await PDFDocument.load(
      await zip.file("invoice-00" + p + ".pdf")!.async("uint8array"),
    );
    assert.equal(doc.getPageCount(), 1);
    assert.equal(doc.getPage(0).getWidth(), 300 + p * 10);
  }
});
test("reconcile 15 sources with missing columns, reject malformed rows, ignore text reflow", () => {
  const merged = combine(
    Array.from({ length: 15 }, (_, n) => ({
      name: n + ".csv",
      text: n ? "id,price\n001,3" : "id\n002",
    })),
  );
  assert.equal(merged.records.length, 15);
  assert.equal(merged.records[1].id, "001");
  assert.deepEqual(merged.report[0].missing, ["price"]);
  assert.throws(() => combine([{ name: "bad.csv", text: "id\n1,2" }]));
  assert.deepEqual(compareText("A long\nphrase", "A long phrase"), []);
});
