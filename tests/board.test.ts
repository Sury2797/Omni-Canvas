import test from "node:test";
import assert from "node:assert/strict";
import {
  makeBoard,
  boardCommand,
  visibleRows,
  reorder,
  compareCV,
  parseCSV,
  exportSnapshot,
  createPlan,
  calendar,
  groups,
  safeURL,
  editCell,
} from "../lib/board";

function jobs() {
  const rows = Array.from({ length: 17 }, (_, i) => ({
    Title: i < 2 ? "Senior Android Developer" : "Android Developer",
    Company: "Company " + i,
    Location: "Remote",
    India: i < 8 ? "Yes" : i < 11 ? "No" : "",
    Remote: i < 16 ? "Yes" : "",
    URL: "https://example.com/jobs/" + i,
    Description: "Kotlin and Jetpack Compose",
  }));
  return makeBoard([...rows, ...rows.slice(0, 3)], "Controlled sample", "jobs");
}

test("counts distinct listings and keeps only confirmed India matches without senior roles", () => {
  const initial = jobs();
  assert.equal(initial.rows.length, 17);
  assert.equal(initial.duplicates, 3);
  const count = boardCommand(
    initial,
    "How many explicitly accept applicants in India?",
  );
  assert.match(count!.answer, /8 confirmed.*3 excluded.*6 unknown/i);
  const narrowed = boardCommand(
    count!.data!,
    "Keep those, remove senior roles.",
  )!.data!;
  assert.deepEqual(
    visibleRows(narrowed).map((r) => r.values.Company),
    [
      "Company 2",
      "Company 3",
      "Company 4",
      "Company 5",
      "Company 6",
      "Company 7",
    ],
  );
  assert.equal(visibleRows(initial).length, 17);
  const remote = boardCommand(initial, "How many are remote?")!;
  assert.match(remote.answer, /16 confirmed.*1 unknown/i);
  assert.equal(
    visibleRows(boardCommand(remote.data!, "Only those")!.data!).length,
    16,
  );
  assert.equal(
    boardCommand(initial, "Send these to the recruiter in India"),
    null,
  );
});

test("local CV comparison omits raw CV, reports missing evidence, invalidates stale analysis and exports selected IDs only", () => {
  const board = jobs();
  const ids = board.rows.slice(2, 5).map((r) => r.id);
  const compared = compareCV(
    { ...board, selected: ids },
    "Private phone 5551212, Kotlin, JavaScript",
  );
  assert.doesNotMatch(JSON.stringify(compared), /5551212/);
  assert.deepEqual(compared.rows[2].comparison?.matched, ["Kotlin"]);
  assert.deepEqual(compared.rows[2].comparison?.gaps, ["Jetpack Compose"]);
  assert.equal(compared.rows[1].comparison, undefined);
  const changed = editCell(compared, ids[0], "Description", "Java only");
  assert.equal(changed.rows[2].comparison, undefined);
  assert.deepEqual(changed.selected, ids);
  changed.rows[3].note = "Private comment";
  const snapshot = exportSnapshot(changed);
  assert.deepEqual(snapshot.ids, ids);
  assert.doesNotMatch(
    JSON.stringify(snapshot),
    /Private comment|5551212|comparison/,
  );
});

test("CSV respects quoting, rejects malformed data, and inventory skips missing stock", () => {
  const board = parseCSV(
    'SKU,Quantity,Note\nA,4,"one, two"\nB,,missing\nC,0,zero\nD,5,boundary',
    "sample.csv",
    "inventory",
  );
  assert.equal(board.rows[0].values.Note, "one, two");
  assert.throws(() => parseCSV("Item,Item\n1,2", "a.csv", "table"));
  assert.throws(() => parseCSV("Item,__proto__\n1,2", "a.csv", "table"));
  assert.throws(() => parseCSV("Item,Stock\nA,1,2", "a.csv", "table"));
  assert.deepEqual(
    reorder({ ...board, threshold: 5 }).map((r) => r.quantity),
    [1, 5],
  );
  const low = boardCommand(board, "Show stock below 3")!.data!;
  assert.deepEqual(
    visibleRows(low).map((r) => r.values.SKU),
    ["C"],
  );
  assert.deepEqual(
    groups(board, "Quantity")
      .map((g) => g.label)
      .sort(),
    ["0", "4", "5", "Unknown"],
  );
  assert.equal(safeURL("javascript:alert(1)"), undefined);
  assert.equal(safeURL("https://name:secret@example.com/"), undefined);
});

test("study calendar uses stable event IDs, UTC instants, and escaped text across daylight saving changes", () => {
  const plan = createPlan(jobs(), "2026-03-07", "America/New_York");
  plan.time = "09:00";
  plan.tasks[0] = "Review, code\nEND:VEVENT";
  const ics = calendar(plan);
  assert.equal(ics.match(/^BEGIN:VEVENT/gm)?.length, 14);
  assert.equal(ics.match(/^END:VEVENT/gm)?.length, 14);
  assert.match(ics, /DTSTART:20260307T140000Z/);
  assert.match(ics, /DTSTART:20260308T130000Z/);
  assert.match(ics, /Review\\, code\\nEND:VEVENT/);
  assert.deepEqual(ics.match(/^UID:.*/gm), calendar(plan).match(/^UID:.*/gm));
  assert.equal(new Set(ics.match(/^UID:.*/gm)).size, 14);
  assert.throws(() => calendar({ ...plan, start: "invalid" }));
});
