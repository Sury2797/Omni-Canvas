"use client";
import { useState } from "react";
import {
  AlertCircle,
  ArrowDownToLine,
  CalendarDays,
  ChartNoAxesColumn,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileUp,
  FilterX,
  Info,
  KanbanSquare,
  Music2,
  Package,
  Plus,
  Search,
  Sparkles,
  Table2,
  X,
} from "lucide-react";
import {
  boardCommand,
  calendar,
  compareCV,
  editCell,
  exportSnapshot,
  groups,
  lessons,
  parseCSV,
  reorder,
  safeURL,
  stockValue,
  verdict,
  visibleRows,
  type BoardData,
} from "../lib/board";
import { Kanban, Audition } from "./BoardModes";
import { download } from "../lib/workspace";
import StatusMark from "./bits/StatusMark";
import WarmTooltip from "./bits/WarmTooltip";
import s from "./Board.module.css";

const bitsEnabled = process.env.NEXT_PUBLIC_OMNI_BITS !== "off";

type Props = {
  data: BoardData;
  update: (data: BoardData) => void;
  chart: boolean;
  link: () => void;
  play?: (url: string) => void;
};
type Panel = Pick<Props, "data" | "update">;
const failure = (e: unknown) =>
  e instanceof Error ? e.message : "Please try again.";

function CSVImport({ data, update }: Panel) {
  const [kind, setKind] = useState(data.kind);
  const [csv, setCSV] = useState("");
  const [file, setFile] = useState("Pasted CSV");
  const [preview, setPreview] = useState<BoardData>();
  const [error, setError] = useState("");
  async function load(f: File) {
    setPreview(undefined);
    try {
      if (f.size > 1_000_000) throw new Error("Choose a CSV under 1 MB.");
      setCSV(await f.text());
      setFile(f.name);
      setError("");
    } catch (e) {
      setError(failure(e));
    }
  }
  return (
    <div className={s.stack}>
      <div className={s.line}>
        <label>
          Board type{" "}
          <select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value as BoardData["kind"]);
              setPreview(undefined);
            }}
          >
            <option value="table">Table</option>
            <option value="jobs">Jobs</option>
            <option value="inventory">Inventory</option>
          </select>
        </label>
        <input
          aria-label="Choose CSV file"
          type="file"
          accept=".csv,.tsv,text/csv"
          onChange={(e) => {
            if (e.target.files?.[0]) void load(e.target.files[0]);
          }}
        />
      </div>
      <label>
        CSV text
        <textarea
          rows={4}
          value={csv}
          maxLength={1000000}
          placeholder={
            kind === "inventory"
              ? "Item,Stock"
              : kind === "jobs"
                ? "Title,Company,India,Remote,URL,Description"
                : "Name,Value"
          }
          onChange={(e) => {
            setCSV(e.target.value);
            setFile("Pasted CSV");
            setPreview(undefined);
          }}
        />
      </label>
      <button
        type="button"
        disabled={!csv.trim()}
        onClick={() => {
          try {
            setPreview(parseCSV(csv, file, kind));
            setError("");
          } catch (e) {
            setError(failure(e));
          }
        }}
      >
        Preview rows
      </button>
      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-[var(--bad)]/40 bg-[var(--base)] px-3 py-2 text-[13px] font-medium"
          style={{ color: "var(--bad)" }}
        >
          <AlertCircle size={15} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
      {preview && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className="status-chip tabular-nums" data-tone="accent">
              {preview.rows.length} records · {preview.columns.length} fields
            </span>
            {kind === "inventory" && (
              <span className="status-chip" data-tone="muted">
                Stock uses whole numbers
              </span>
            )}
            {data.rows.length > 0 && (
              <span className="status-chip" data-tone="warn">
                Replaces this board and clears selection
              </span>
            )}
          </div>
          <div className={s.grid}>
            <table>
              <thead>
                <tr>
                  {preview.columns.map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.rows.slice(0, 3).map((row) => (
                  <tr key={row.id}>
                    {preview.columns.map((c) => (
                      <td key={c}>{row.values[c] || "—"}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            className="primary"
            onClick={() => update(preview)}
          >
            Use these rows
          </button>
        </>
      )}
    </div>
  );
}

function Exports({ data }: Pick<Props, "data">) {
  const [columns, setColumns] = useState(
    data.columns.filter(
      (c) =>
        !/(?:private|cv\b|resume|note|secret|password|token|api.?key)/i.test(c),
    ),
  );
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState("");
  const snapshot = exportSnapshot(data, columns);
  const hidden =
    data.selected.length -
    visibleRows(data).filter((r) => data.selected.includes(r.id)).length;
  async function run(format: string) {
    setBusy(true);
    setFailed(false);
    setStatus("Preparing and reopening your file…");
    try {
      const response = await fetch("/api/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...snapshot, format }),
      });
      if (!response.ok) throw Error((await response.text()).slice(0, 220));
      if (
        response.headers.get("X-Verified-Rows") !== String(snapshot.ids.length)
      )
        throw Error("The file could not be verified.");
      const file = await response.blob();
      download("board." + format, file);
      let history = "";
      try {
        await (
          await import("./Artifacts")
        ).remember("board." + format, file, snapshot.ids.length);
      } catch {
        history = " Browser copy unavailable.";
      }
      setStatus(
        "Reopened " +
          format.toUpperCase() +
          " for " +
          snapshot.ids.length +
          " records. Download started." +
          history,
      );
    } catch (e) {
      setFailed(true);
      setStatus(failure(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={s.stack}>
      <div className="flex flex-wrap items-center gap-2">
        <strong className="tabular-nums">
          {snapshot.ids.length} {data.selected.length ? "selected" : "visible"}{" "}
          records
        </strong>
        {hidden > 0 && (
          <span className="status-chip tabular-nums" data-tone="warn">
            {hidden} hidden by filters
          </span>
        )}
        <span className="status-chip inline-flex items-center gap-1" data-tone="muted">
          <Info size={12} aria-hidden="true" />
          IDs &amp; source included · private notes excluded
        </span>
      </div>
      <div className={s.line}>
        {data.columns.map((c) => (
          <label className={s.check} key={c}>
            <input
              type="checkbox"
              checked={columns.includes(c)}
              onChange={() =>
                setColumns(
                  data.columns.filter((k) =>
                    k === c ? !columns.includes(k) : columns.includes(k),
                  ),
                )
              }
            />
            {c}
          </label>
        ))}
      </div>
      <div className={s.line}>
        {["xlsx", "pdf", "zip"].map((format) => (
          <button
            type="button"
            key={format}
            className={format === "xlsx" ? "primary" : undefined}
            disabled={busy || !snapshot.ids.length || !columns.length}
            onClick={() => void run(format)}
          >
            <ArrowDownToLine size={15} aria-hidden="true" />
            Download {format.toUpperCase()}
          </button>
        ))}
      </div>
      <small>
        ZIP bundles workbook, PDF, and manifest. Use XLSX for multilingual text.
      </small>
      {status && (
        <div
          role={failed ? "alert" : "status"}
          aria-live="polite"
          className="flex items-center gap-2 text-[13px]"
          style={failed ? { color: "var(--bad)" } : undefined}
        >
          {bitsEnabled && (
            <StatusMark
              status={busy ? "running" : failed ? "failed" : "done"}
              size={15}
              color={failed ? "var(--bad)" : "var(--accent)"}
              doneColor="var(--accent)"
              errorColor="var(--bad)"
              strike={false}
            />
          )}
          <span>{status}</span>
        </div>
      )}
    </div>
  );
}

function Comparison({ data, update, play }: Panel & Pick<Props, "play">) {
  const [text, setText] = useState("");
  const selected = data.rows.filter((r) => data.selected.includes(r.id));
  const gaps = [...new Set(selected.flatMap((r) => r.comparison?.gaps ?? []))];
  if (!selected.length)
    return (
      <div className={`${s.emptyState ?? ""} empty-card p-4`}>
        <p className="font-medium text-[var(--ink)]">No listings selected</p>
        <small>Select one or more listings in Rows first.</small>
      </div>
    );
  return (
    <div className={s.stack}>
      <div className="flex flex-wrap items-center gap-2">
        <strong>CV comparison · {selected.length} selected</strong>
        <span className="status-chip" data-tone="accent">
          On-device only · skill labels saved
        </span>
      </div>
      <small>
        Checks named skills against your text locally. A missing mention leaves
        experience unverified.
      </small>
      <label>
        CV text
        <textarea
          autoComplete="off"
          spellCheck={false}
          rows={3}
          maxLength={100000}
          placeholder="Paste only the experience you want to compare"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <div className={s.line}>
        <button
          type="button"
          className="primary"
          disabled={!text.trim()}
          onClick={() => {
            update(compareCV(data, text));
            setText("");
          }}
        >
          Compare privately
        </button>
        {selected.some((r) => r.comparison) && (
          <button
            type="button"
            onClick={() =>
              update({
                ...data,
                rows: data.rows.map((r) =>
                  data.selected.includes(r.id)
                    ? { ...r, comparison: undefined }
                    : r,
                ),
              })
            }
          >
            Clear results
          </button>
        )}
      </div>
      {selected.map(({ values: v, id, comparison }) => (
        <div key={id} className={s.record}>
          <strong>
            {v.Company} · {v.Title}
          </strong>
          {comparison && (
            <>
              <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                <span className="text-[var(--muted)]">In both</span>
                {comparison.matched.length ? (
                  comparison.matched.map((skill) => (
                    <span
                      key={skill}
                      className="status-chip"
                      data-tone="ok"
                    >
                      {skill}
                    </span>
                  ))
                ) : (
                  <span className="text-[var(--muted)]">
                    No matching keywords
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                <span className="text-[var(--muted)]">Missing from CV</span>
                {comparison.gaps.length ? (
                  comparison.gaps.map((skill) => (
                    <span
                      key={skill}
                      className="status-chip"
                      data-tone="warn"
                    >
                      {skill}
                    </span>
                  ))
                ) : (
                  <span className="text-[var(--muted)]">
                    No other recognized keywords
                  </span>
                )}
              </div>
              <details>
                <summary>Listing evidence</summary>
                {[v.Description, v.Skills, v.Requirements]
                  .filter(Boolean)
                  .join(" · ") || "Title only"}
              </details>
            </>
          )}
        </div>
      ))}
      {!!gaps.length && (
        <>
          <strong>Study resources</strong>
          <div className={s.line}>
            {gaps.map((skill) =>
              lessons[skill] ? (
                <a
                  key={skill}
                  href={lessons[skill]}
                  target="_blank"
                  rel="noreferrer"
                >
                  {skill}
                </a>
              ) : (
                <span key={skill}>{skill} · no linked lesson</span>
              ),
            )}
          </div>
          {gaps.includes("Jetpack Compose") && play && (
            <button
              type="button"
              onClick={() =>
                play("https://www.youtube.com/watch?v=qvDo0SKR8-k")
              }
            >
              Open Compose workshop in player
            </button>
          )}
        </>
      )}
    </div>
  );
}

function Study({ data, update }: Panel) {
  const [error, setError] = useState("");
  const plan = data.plan;
  if (!plan) return null;
  const change = (patch: Partial<typeof plan>) => {
    setError("");
    update({ ...data, plan: { ...plan, ...patch } });
  };
  return (
    <div className={s.stack}>
      <div className={s.line}>
        <label>
          Start{" "}
          <input
            type="date"
            value={plan.start}
            onChange={(e) => change({ start: e.target.value })}
          />
        </label>
        <label>
          Time{" "}
          <input
            type="time"
            value={plan.time}
            onChange={(e) => change({ time: e.target.value })}
          />
        </label>
        <label>
          Minutes{" "}
          <input
            className={s.num}
            type="number"
            min={1}
            max={720}
            value={plan.minutes || ""}
            onChange={(e) => change({ minutes: Number(e.target.value) })}
          />
        </label>
        <label>
          Time zone{" "}
          <input
            className={s.zone}
            value={plan.zone}
            onChange={(e) => change({ zone: e.target.value })}
          />
        </label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="status-chip" data-tone="muted">
          Local study plan · conflicts unchecked
        </span>
        <button
          type="button"
          className="primary"
          onClick={() => {
            try {
              download(
                "study.ics",
                new Blob([calendar(plan)], {
                  type: "text/calendar;charset=utf-8",
                }),
              );
            } catch (e) {
              setError(failure(e));
            }
          }}
        >
          <CalendarDays size={15} aria-hidden="true" />
          Save calendar file
        </button>
      </div>
      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-[var(--bad)]/40 bg-[var(--base)] px-3 py-2 text-[13px] font-medium"
          style={{ color: "var(--bad)" }}
        >
          <AlertCircle size={15} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
      {plan.tasks.map((task, i) => (
        <label key={i} className={s.day}>
          Day {i + 1}
          <input
            maxLength={180}
            value={task}
            onChange={(e) =>
              change({
                tasks: plan.tasks.map((value, index) =>
                  index === i ? e.target.value : value,
                ),
              })
            }
          />
        </label>
      ))}
    </div>
  );
}

function Inventory({ data, update }: Panel) {
  const invalid = data.rows.filter(
    (r) => stockValue(r.values[data.stock]) === undefined,
  ).length;
  return (
    <div className={s.line}>
      <label>
        Stock field{" "}
        <select
          value={data.stock}
          onChange={(e) =>
            update({ ...data, stock: e.target.value, quantities: {} })
          }
        >
          <option value="" disabled>
            Choose field
          </option>
          {data.columns.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label>
        Below{" "}
        <input
          type="number"
          min={0}
          className={s.num}
          value={data.threshold}
          onChange={(e) => {
            const n = stockValue(e.target.value);
            if (n !== undefined)
              update({ ...data, threshold: n, quantities: {} });
          }}
        />
      </label>
      <button
        type="button"
        disabled={!data.stock}
        aria-pressed={!!data.filters.low}
        onClick={() =>
          update({
            ...data,
            filters: { ...data.filters, low: !data.filters.low },
          })
        }
      >
        Low stock
      </button>
      {invalid > 0 && data.stock && (
        <span className="status-chip tabular-nums" data-tone="warn">
          {invalid} unverified
        </span>
      )}
    </div>
  );
}

function DraftOrder({ data, update }: Panel) {
  const order = reorder(data);
  const field = data.columns.find((c) => c !== data.stock) ?? data.columns[0];
  return (
    <div className={s.stack}>
      <div className="flex flex-wrap items-center gap-2">
        <strong className="tabular-nums">
          Draft order · {order.reduce((sum, r) => sum + r.quantity, 0)} units
        </strong>
        <span className="status-chip" data-tone="muted">
          Draft only · nothing is sent
        </span>
      </div>
      <small>
        Visible items below {data.threshold}. Changing the threshold resets
        quantities.
      </small>
      {!order.length && (
        <div className={`${s.emptyState ?? ""} empty-card p-4`}>
          <p className="font-medium text-[var(--ink)]">
            No low stock with verified quantities
          </p>
        </div>
      )}
      {order.map((row) => (
        <label className={s.day} key={row.id}>
          {row.values[field]} · {row.stock} on hand
          <input
            className={s.num}
            aria-label={"Order quantity for " + row.values[field]}
            type="number"
            min={0}
            value={row.quantity}
            onChange={(e) => {
              const n = stockValue(e.target.value);
              if (n !== undefined)
                update({
                  ...data,
                  quantities: { ...data.quantities, [row.id]: n },
                });
            }}
          />
        </label>
      ))}
      <button
        type="button"
        disabled={!order.some((row) => row.quantity)}
        onClick={() =>
          download(
            "reorder-draft.json",
            JSON.stringify(
              {
                status: "draft",
                source: data.source,
                items: order
                  .filter((r) => r.quantity)
                  .map((r) => ({
                    id: r.id,
                    item: r.values[field],
                    quantity: r.quantity,
                  })),
              },
              null,
              2,
            ),
          )
        }
      >
        Save draft order
      </button>
    </div>
  );
}

function Records({
  data,
  update,
  openImport,
}: Panel & { openImport: () => void }) {
  const [page, setPage] = useState(0);
  const [inspect, setInspect] = useState("");
  const [field, setField] = useState("");
  const rows = visibleRows(data);
  const index = Math.max(0, Math.min(page, Math.ceil(rows.length / 50) - 1));
  const selected = new Set(data.selected);
  const all = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const hasComparison = data.rows.some((r) => r.comparison);
  const detail = data.rows.find((r) => r.id === inspect);
  const filters = data.filters;
  const filtered = !!data.search || Object.values(filters).some(Boolean);
  const clear = () => {
    update({ ...data, search: "", filters: {}, focus: undefined });
    setPage(0);
  };
  const toggle = (key: "India" | "Remote" | "excludeSenior" | "selected") => {
    update({ ...data, filters: { ...filters, [key]: !filters[key] } });
    setPage(0);
  };
  const name = (v: Record<string, string>) =>
    v.Title || v[data.columns[0]] || "Untitled";
  function add() {
    const row = {
      id: crypto.randomUUID(),
      values: Object.fromEntries(data.columns.map((k) => [k, ""])),
    };
    update({ ...data, rows: [row, ...data.rows] });
    setInspect(row.id);
    setPage(0);
  }
  const validField =
    field.trim() &&
    field.trim() !== "prototype" &&
    !Object.hasOwn(Object.prototype, field.trim()) &&
    !data.columns.some((v) => v.toLowerCase() === field.trim().toLowerCase());
  return (
    <>
      <div className={s.line}>
        <label className={s.search}>
          <Search size={14} />
          <input
            aria-label="Search rows"
            placeholder="Search rows"
            value={data.search}
            onChange={(e) => {
              setPage(0);
              update({ ...data, search: e.target.value });
            }}
          />
        </label>
        {data.kind === "jobs" && (
          <>
            <button
              type="button"
              aria-pressed={!!filters.India}
              onClick={() => toggle("India")}
            >
              {typeof filters.India === "string"
                ? "India · " + filters.India
                : "India eligible"}
            </button>
            <button
              type="button"
              aria-pressed={!!filters.Remote}
              onClick={() => toggle("Remote")}
            >
              {typeof filters.Remote === "string"
                ? "Remote · " + filters.Remote
                : "Remote only"}
            </button>
            <button
              type="button"
              aria-pressed={!!filters.excludeSenior}
              onClick={() => toggle("excludeSenior")}
            >
              Exclude senior
            </button>
          </>
        )}
        {filtered && rows.length > 0 && (
          <button type="button" onClick={clear}>
            <FilterX size={14} aria-hidden="true" />
            Clear filters
          </button>
        )}
        <button type="button" onClick={add}>
          <Plus size={14} aria-hidden="true" />
          Row
        </button>
      </div>
      {(filters.since != null || filters.maxYears != null) && (
        <div className="flex flex-wrap gap-2">
          {filters.since != null && (
            <span className="status-chip" data-tone="muted">
              24 h from {new Date(filters.since).toISOString()} · missing
              timestamps excluded
            </span>
          )}
          {filters.maxYears != null && (
            <span className="status-chip" data-tone="muted">
              Experience ≤ {filters.maxYears} yrs · missing excluded
            </span>
          )}
        </div>
      )}
      <div
        className={`${s.line} ${selected.size > 0 ? (s.selectionBar ?? "") : ""} ${selected.size > 0 ? "rounded-lg border border-[var(--accent)]/40 bg-[var(--base)] px-2.5 py-1.5" : ""}`}
      >
        <b className="tabular-nums">
          {rows.length} of {data.rows.length}
        </b>
        <button
          type="button"
          className={s.pill}
          aria-pressed={!!filters.selected}
          disabled={!selected.size && !filters.selected}
          onClick={() => toggle("selected")}
        >
          {selected.size} selected
        </button>
        {selected.size > 0 && (
          <button
            type="button"
            className="ghost"
            onClick={() =>
              update({
                ...data,
                selected: [],
                filters: { ...filters, selected: false },
              })
            }
          >
            Deselect all
          </button>
        )}
        {rows.length > 50 && (
          <div className="ml-auto inline-flex items-center gap-1.5">
            {bitsEnabled ? (
              <WarmTooltip content="Previous rows" size="sm">
                <button
                  type="button"
                  disabled={!index}
                  aria-label="Previous rows"
                  onClick={() => setPage(index - 1)}
                >
                  <ChevronLeft size={14} aria-hidden="true" />
                </button>
              </WarmTooltip>
            ) : (
              <button
                type="button"
                disabled={!index}
                aria-label="Previous rows"
                onClick={() => setPage(index - 1)}
              >
                <ChevronLeft size={14} aria-hidden="true" />
              </button>
            )}
            <span className="tabular-nums">
              {index + 1} / {Math.ceil(rows.length / 50)}
            </span>
            {bitsEnabled ? (
              <WarmTooltip content="Next rows" size="sm">
                <button
                  type="button"
                  disabled={(index + 1) * 50 >= rows.length}
                  aria-label="Next rows"
                  onClick={() => setPage(index + 1)}
                >
                  <ChevronRight size={14} aria-hidden="true" />
                </button>
              </WarmTooltip>
            ) : (
              <button
                type="button"
                disabled={(index + 1) * 50 >= rows.length}
                aria-label="Next rows"
                onClick={() => setPage(index + 1)}
              >
                <ChevronRight size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>
      {detail && (
        <div
          className={`${s.record} rounded-xl border border-[var(--line)] bg-[var(--base)] p-3`}
        >
          <div className={`${s.line} justify-between`}>
            <strong>
              {name(detail.values)} ·{" "}
              <span className="font-mono text-[12px] text-[var(--muted)]">
                {detail.id.slice(0, 8)}
              </span>
            </strong>
            <button
              type="button"
              className="ghost"
              onClick={() => setInspect("")}
            >
              <X size={14} aria-hidden="true" />
              Close details
            </button>
          </div>
          <label>
            Personal note
            <textarea
              rows={2}
              value={detail.note ?? ""}
              onChange={(e) =>
                update({
                  ...data,
                  rows: data.rows.map((r) =>
                    r === detail ? { ...r, note: e.target.value } : r,
                  ),
                })
              }
            />
          </label>
          <div className={s.fields}>
            {data.columns.map((c) => (
              <label key={c}>
                {c}
                {c === "Description" ? (
                  <textarea
                    rows={4}
                    value={detail.values[c]}
                    onChange={(e) =>
                      update(editCell(data, detail.id, c, e.target.value))
                    }
                  />
                ) : (
                  <input
                    value={detail.values[c]}
                    onChange={(e) =>
                      update(editCell(data, detail.id, c, e.target.value))
                    }
                  />
                )}
              </label>
            ))}
          </div>
          {detail.original && (
            <details>
              <summary>Original evidence</summary>
              {Object.entries(detail.original)
                .filter(([key, v]) => v !== detail.values[key])
                .map(([key, v]) => (
                  <p key={key}>
                    {key} · {v || "Blank"}
                  </p>
                ))}
            </details>
          )}
          {detail.duplicates?.map((d, i) => (
            <p key={i}>
              Duplicate record · {d.Company} · {d.Title} · {d.Posted} · {d.URL}
            </p>
          ))}
        </div>
      )}
      {!rows.length ? (
        data.rows.length ? (
          <div
            className={`${s.emptyState ?? ""} empty-card flex flex-col items-start gap-2 p-4`}
          >
            <div className="flex items-center gap-2 font-medium text-[var(--ink)]">
              <FilterX size={16} aria-hidden="true" />
              <span>No rows match</span>
            </div>
            <small>Clear filters to see all {data.rows.length} records.</small>
            <button type="button" className="primary" onClick={clear}>
              Clear filters
            </button>
          </div>
        ) : (
          <div
            className={`${s.emptyState ?? ""} empty-card flex flex-col items-start gap-2 p-4`}
          >
            <div className="flex items-center gap-2 font-medium text-[var(--ink)]">
              <Table2 size={16} aria-hidden="true" />
              <span>No records yet</span>
            </div>
            <small>Add a blank row or import a CSV file to populate this board.</small>
            <div className={s.line}>
              <button type="button" className="primary" onClick={add}>
                <Plus size={14} aria-hidden="true" />
                Add row
              </button>
              <button type="button" onClick={openImport}>
                <FileUp size={14} aria-hidden="true" />
                Import CSV file
              </button>
            </div>
          </div>
        )
      ) : (
        <div className={s.grid}>
          <table>
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label="Select visible rows"
                    checked={all}
                    onChange={() => {
                      const next = new Set(selected);
                      for (const r of rows)
                        if (all) next.delete(r.id);
                        else next.add(r.id);
                      update({ ...data, selected: [...next] });
                    }}
                  />
                </th>
                {data.columns.map((c, i) => (
                  <th key={c}>
                    {c}
                    {i === 0 && hasComparison && " · Skill gaps"}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(index * 50, index * 50 + 50).map((row, i) => (
                <tr key={row.id} aria-selected={selected.has(row.id)}>
                  <td>
                    <input
                      aria-label={
                        "Select " +
                        (index * 50 + i + 1) +
                        " · " +
                        name(row.values)
                      }
                      type="checkbox"
                      checked={selected.has(row.id)}
                      onChange={() => {
                        update({
                          ...data,
                          selected: selected.has(row.id)
                            ? data.selected.filter((id) => id !== row.id)
                            : [...data.selected, row.id],
                        });
                      }}
                    />
                  </td>
                  {data.columns.map((c, n) => {
                    const value = row.values[c] || "";
                    const url =
                      /^(url|source|link)$/i.test(c) && safeURL(value);
                    return (
                      <td key={c}>
                        {n === 0 ? (
                          <>
                            <button
                              type="button"
                              className={s.open}
                              title={value || "Edit record"}
                              onClick={() => setInspect(row.id)}
                            >
                              {value || "Edit row"}
                            </button>
                            {row.note && <small>Has note</small>}
                            {row.comparison && (
                              <small>
                                CV gaps ·{" "}
                                {row.comparison.gaps.join(", ") ||
                                  "None identified"}
                              </small>
                            )}
                          </>
                        ) : url ? (
                          <a target="_blank" rel="noreferrer" href={url}>
                            Source <ExternalLink size={12} />
                          </a>
                        ) : data.kind === "jobs" &&
                          (c === "India" || c === "Remote") ? (
                          <span data-verdict={verdict(value, c)}>
                            {verdict(value, c)}
                          </span>
                        ) : (
                          <input
                            aria-label={c + " row " + (index * 50 + i + 1)}
                            title={value}
                            value={value}
                            placeholder="—"
                            onChange={(e) =>
                              update(editCell(data, row.id, c, e.target.value))
                            }
                          />
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <details className={s.details}>
        <summary>
          {data.duplicates > 0
            ? data.duplicates + " duplicates grouped · "
            : ""}
          Source and fields
        </summary>
        <p>
          {data.source} · Loaded {new Date(data.loaded).toLocaleString()}
        </p>
        <div className={s.line}>
          <input
            placeholder="Field name"
            aria-label="New field"
            maxLength={100}
            value={field}
            onChange={(e) => setField(e.target.value)}
          />
          <button
            type="button"
            disabled={!validField}
            onClick={() => {
              update({
                ...data,
                columns: [...data.columns, field.trim()],
                rows: data.rows.map((r) => ({
                  ...r,
                  values: { ...r.values, [field.trim()]: "" },
                })),
              });
              setField("");
            }}
          >
            Add field
          </button>
        </div>
      </details>
    </>
  );
}

function Chart({ data, update }: Panel) {
  const counts = groups(data, data.groupBy);
  const rows = visibleRows(data);
  return (
    <section className={s.board}>
      <div className={s.line}>
        <label>
          Group rows by{" "}
          <select
            value={data.groupBy}
            onChange={(e) => update({ ...data, groupBy: e.target.value })}
          >
            {data.columns.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <span>
          {rows.length} visible · {data.selected.length} selected
        </span>
      </div>
      {!rows.length && (
        <div className={`${s.emptyState ?? ""} empty-card p-4`}>
          <p className="font-medium text-[var(--ink)]">
            No rows match the board filters
          </p>
        </div>
      )}
      {counts.map(({ label, value }) => (
        <div className={s.bar} key={label}>
          <span title={label}>{label}</span>
          <div>
            <i style={{ width: (100 * value) / counts[0].value + "%" }} />
          </div>
          <b>{value}</b>
        </div>
      ))}
    </section>
  );
}

export default function Board({ data, update, chart, link, play }: Props) {
  if (chart) return <Chart data={data} update={update} />;
  const mode = data.mode;
  const panel = { data, update };
  function open(mode: BoardData["mode"]) {
    if (mode === "plan") update(boardCommand(data, "14-day plan")!.data!);
    else update({ ...data, mode });
  }
  return (
    <section className={s.board}>
      <div className={`${s.tools} ${s.stickyBar ?? ""}`}>
        <button
          type="button"
          aria-pressed={mode === "table"}
          onClick={() => open("table")}
        >
          <Table2 size={14} aria-hidden="true" />
          Rows
        </button>
        <button
          type="button"
          aria-pressed={mode === "kanban"}
          onClick={() => open("kanban")}
        >
          <KanbanSquare size={14} aria-hidden="true" />
          Kanban
        </button>
        {data.kind !== "jobs" && (
          <button
            type="button"
            aria-pressed={mode === "sound"}
            onClick={() => open("sound")}
          >
            <Music2 size={14} aria-hidden="true" />
            Sound
          </button>
        )}
        {data.kind === "jobs" && (
          <>
            <button
              type="button"
              aria-pressed={mode === "compare"}
              onClick={() => open("compare")}
            >
              <Sparkles size={14} aria-hidden="true" />
              Compare CV
            </button>
            <button
              type="button"
              aria-pressed={mode === "plan"}
              onClick={() => open("plan")}
            >
              <CalendarDays size={14} aria-hidden="true" />
              14-day plan
            </button>
          </>
        )}
        {data.kind === "inventory" && (
          <button
            type="button"
            disabled={!data.stock}
            aria-pressed={mode === "reorder"}
            onClick={() => open("reorder")}
          >
            <Package size={14} aria-hidden="true" />
            Draft order
          </button>
        )}
        <button type="button" onClick={link}>
          <ChartNoAxesColumn size={15} aria-hidden="true" />
          Link chart
        </button>
        <button
          type="button"
          aria-pressed={mode === "import"}
          onClick={() => open("import")}
        >
          <FileUp size={15} aria-hidden="true" />
          Import CSV
        </button>
        <button
          type="button"
          aria-pressed={mode === "export"}
          onClick={() => open("export")}
        >
          <ArrowDownToLine size={15} aria-hidden="true" />
          Export
        </button>
      </div>
      {data.kind === "inventory" &&
        (mode === "table" || mode === "reorder") && <Inventory {...panel} />}
      {mode === "kanban" && <Kanban {...panel} />}
      {mode === "sound" && <Audition {...panel} />}
      {mode === "table" && (
        <Records {...panel} openImport={() => open("import")} />
      )}
      {mode === "import" && <CSVImport {...panel} />}
      {mode === "compare" && <Comparison {...panel} play={play} />}
      {mode === "plan" && <Study {...panel} />}
      {mode === "reorder" && <DraftOrder {...panel} />}
      {mode === "export" && <Exports data={data} />}
    </section>
  );
}
