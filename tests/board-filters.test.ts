import test from "node:test";
import assert from "node:assert/strict";
import {
  makeBoard,
  boardCommand,
  visibleRows,
  calendar,
  createPlan,
  compareCV,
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

test("a remote label cannot imply India eligibility, conflicting evidence stays unknown", () => {
  const board = makeBoard(
    [
      {
        Title: "Role",
        Company: "A",
        Location: "USA",
        India: "Remote",
        Remote: "Yes",
      },
      {
        Title: "Role",
        Company: "B",
        Location: "Global",
        India: "Yes",
        Remote: "Yes",
      },
      {
        Title: "Role",
        Company: "B",
        Location: "Global",
        India: "No",
        Remote: "Yes",
      },
    ],
    "Sample",
    "jobs",
  );
  assert.match(
    boardCommand(board, "How many are eligible in India?")!.answer,
    /0 confirmed.*2 unknown/,
  );
  assert.equal(
    visibleRows(boardCommand(board, "show only India")!.data!).length,
    0,
  );
});
test("unknown and excluded counts, negative filters and explicit selection retain their scope", () => {
  const board = jobs();
  const q = boardCommand(board, "How many have unknown India eligibility?")!;
  assert.equal(
    visibleRows(boardCommand(q.data!, "Keep those")!.data!).length,
    6,
  );
  assert.equal(
    visibleRows(boardCommand(board, "Show only non-remote")!.data!).length,
    0,
  );
  const selected = { ...board, selected: [board.rows[3].id] };
  assert.match(
    boardCommand(selected, "How many selected jobs are remote?")!.answer,
    /1 confirmed.*1 visible/,
  );
  assert.equal(
    boardCommand(board, "Find me 20 remote roles and show them")?.data,
    undefined,
  );
});
test("study plan progresses on one topic without repeating tasks and handles invalid calendar times", () => {
  const data = jobs();
  data.selected = [data.rows[3].id];
  const plan = createPlan(
    compareCV(data, "Kotlin"),
    "2026-03-07",
    "America/New_York",
  );
  assert.equal(new Set(plan.tasks).size, 14);
  assert.throws(() => calendar({ ...plan, time: "02:30" }));
});
test("editing a source row preserves the evidence before user changes", () => {
  const data = jobs();
  const row = data.rows[4];
  const updated = editCell(
    editCell(data, row.id, "Company", "Revised"),
    row.id,
    "Company",
    "New",
  );
  assert.equal(updated.rows[4].original?.Company, "Company 4");
});
