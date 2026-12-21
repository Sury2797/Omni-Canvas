import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { tsImport } from "tsx/esm/api";
const { validateGeneration } = await tsImport(
  "../lib/program.ts",
  import.meta.url,
);
const dir = "../qa/generative/";
const visible = new Map();
if (existsSync(dir + "visible-cases.jsonl")) {
  for (const line of readFileSync(dir + "visible-cases.jsonl", "utf8")
    .trim()
    .split("\n")
    .filter(Boolean)) {
    const row = JSON.parse(line);
    visible.set(row.id, row);
  }
}
const browser = {
  tested: 0,
  replayed: 0,
  local: 0,
  retry: 0,
  inspect: 0,
  canvas: 0,
  answer: 0,
  errors: 0,
};
const cases = JSON.parse(readFileSync("../qa/scenarios.json", "utf8"));
const history = readFileSync(dir + "catalogue.jsonl", "utf8")
  .trim()
  .split("\n")
  .filter(Boolean)
  .map((line) => JSON.parse(line));
const totals = {
  cases: cases.length,
  attempted: 0,
  withOutput: 0,
  validated: 0,
  individual: 0,
  grouped: 0,
  rejected: 0,
  unavailable: 0,
  pending: 0,
};
const count = {};
const follow = [];
const quote = (s) =>
  '"' +
  String(s ?? "")
    .replaceAll('"', '""')
    .replaceAll(/\s+/g, " ") +
  '"';
const table = [
  [
    "Case",
    "Prompt",
    "Evidence",
    "Provider",
    "Validation",
    "First response",
    "Expected behavior",
    "Recovery still to verify",
    "Browser route",
    "Visible state",
    "Observed text",
  ],
];
const escape = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const cards = [];
for (const c of cases) {
  const entries = history.filter(
    (row) => row.id === c.id && row.text === c.prompt,
  );
  const row = entries.at(-1);
  let type = "pending",
    detail = "",
    evidence = "";
  if (row) {
    totals.attempted++;
    evidence = row.batch ? "Grouped" : "Individual";
    if (entries.some((entry) => entry.code)) totals.withOutput++;
    if (row.code) {
      try {
        const value = validateGeneration(c.prompt, "", row.code);
        totals.validated++;
        totals[row.batch ? "grouped" : "individual"]++;
        type = value.type;
        if (
          type === "sheet" &&
          value.blocks.length === 1 &&
          value.blocks[0].type === "TextBlock"
        )
          type = "text";
        count[type] = (count[type] || 0) + 1;
        detail =
          type === "ask"
            ? value.question
            : type === "tool"
              ? value.kind + " · " + value.query
              : type === "grid"
                ? value.title
                : value.blocks
                    .map((b) => b.props.label || b.props.text || b.type)
                    .join(" / ");
      } catch (error) {
        totals.rejected++;
        type = "rejected";
        detail = error.message.slice(0, 180);
      }
    } else {
      if (row.rejection) {
        totals.rejected++;
        type = "rejected";
        detail = row.rejection.reason;
      } else {
        type = "unavailable";
        totals.unavailable++;
        detail = row.error;
      }
    }
  } else totals.pending++;
  if (["rejected", "unavailable", "pending"].includes(type)) follow.push(c.id);
  const source =
    row?.provider || row?.routes?.map((p) => p.name).join(" / ") || "";
  const observed = visible.get(c.id);
  const routeLabel = observed
    ? observed.requests
      ? "Recorded AI"
      : "Local routing"
    : "";
  if (observed) {
    browser.tested++;
    browser[observed.requests ? "replayed" : "local"]++;
    browser[observed.state]++;
    browser.errors += observed.errors.length;
  }
  const screen = observed
    ? routeLabel +
      " · " +
      observed.state +
      " · " +
      (observed.summary || observed.detail) +
      (observed.source !== row?.time ? " (earlier response)" : "")
    : "Pending";
  table.push([
    c.id,
    c.prompt,
    evidence,
    source,
    type,
    detail,
    c.expected,
    c.recovery,
    routeLabel,
    observed?.state,
    screen,
  ]);
  cards.push(
    '<details data-kind="' +
      type +
      '"><summary><b>' +
      c.id +
      "</b><span>" +
      escape(c.prompt) +
      "</span><em>" +
      type +
      "</em></summary><div>" +
      escape(evidence + " · " + source) +
      "<p>" +
      escape(detail) +
      "</p><h3>Chrome observation</h3><p>" +
      escape(screen) +
      "</p><h3>Target behavior</h3>" +
      escape(c.expected) +
      "<h3>Recovery check</h3>" +
      escape(c.recovery) +
      "<pre>" +
      escape(row?.code || row?.rejection?.layout) +
      "</pre></div></details>",
  );
}
const stats = { ...totals, count, follow, browser };
writeFileSync(dir + "coverage.json", JSON.stringify(stats, null, 2));
writeFileSync(
  dir + "live-cases.csv",
  table.map((row) => row.map(quote).join(",")).join("\r\n"),
);
writeFileSync(
  dir + "live-cases.html",
  '<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>OmniCanvas · Live generation checks</title><style>body{max-width:940px;margin:5vh auto;padding:0 4vw;font:16px/1.55 system-ui;background:#f6f8ff;color:#122347}h1{letter-spacing:-.04em;line-height:1.1}details{border-bottom:1px solid #cad2e3}summary{cursor:pointer;display:flex;gap:12px;padding:15px 0}em{margin-left:auto;color:#2448cc;font-style:normal}details div{padding:12px;background:white}h3{margin-bottom:2px;font-size:15px}pre{white-space:pre-wrap;overflow-wrap:anywhere}input,select{padding:10px;border-radius:8px;border:1px solid #8594af;margin:8px 0;font:inherit;max-width:95%}b{font-variant-numeric:tabular-nums}details[open] summary{font-weight:bold}</style><h1>Live generation checks</h1><p>' +
    browser.tested +
    " prompts checked in Chrome. " +
    browser.replayed +
    " used recorded responses and " +
    browser.local +
    " followed local routing. " +
    browser.retry +
    " showed Retry. " +
    browser.inspect +
    " need inspection. " +
    browser.errors +
    " uncaught errors.</p><p>" +
    totals.validated +
    " of " +
    cases.length +
    " responses passed layout validation. " +
    totals.individual +
    " individual and " +
    totals.grouped +
    " grouped responses. " +
    totals.rejected +
    " rejected, " +
    totals.unavailable +
    " unavailable, " +
    totals.pending +
    ' pending.</p><p>Each prompt starts without files or account access. Expand a row to inspect the model output and compare it with the scenario. Layout validation cannot establish correctness, external success or recovery. No proposed actions were executed by this test.</p><input placeholder="Find a prompt or case" aria-label="Search"> <select aria-label="Response type"><option value="">All responses</option>' +
    [...Object.keys(count), "unavailable", "rejected", "pending"]
      .map((k) => "<option>" + k + "</option>")
      .join("") +
    "</select>" +
    cards.join("") +
    '<script>const q=document.querySelector("input"),s=document.querySelector("select");document.oninput=()=>document.querySelectorAll("details").forEach(d=>{d.hidden=(s.value&&d.dataset.kind!==s.value)||!d.querySelector("summary").textContent.toLowerCase().includes(q.value.toLowerCase())})</script>',
);
console.log(totals, count, follow.slice(0, 12));
