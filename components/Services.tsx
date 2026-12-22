"use client";

import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
  createContext,
  useContext,
} from "react";
import { createLibrary, defineComponent } from "@openuidev/react-lang";
import { FieldCaption } from "./ContextIcon";
import { Renderer } from "./Air";
import { z } from "zod";
import { takeLookup } from "../lib/auto-lookup";
import ResultCanvas from "./ResultCanvas";
import { makeBoard, type BoardData } from "../lib/board";
import {
  readServiceStream,
  type CanvasFrame,
  type Preview,
} from "../lib/service-stream";
import { authHeaders } from "../lib/guest";
const hosted = process.env.NEXT_PUBLIC_OMNI_HOSTED === "yes";
import CallChip from "./bits/CallChip";
import LatticeLoader from "./bits/LatticeLoader";
import StatusMark from "./bits/StatusMark";
import {
  AlertCircle,
  ArrowUpRight,
  CalendarClock,
  Check,
  CircleStop,
  Database,
  FileCheck2,
  Search,
  SearchX,
} from "lucide-react";

const RefineFrame = lazy(() => import("./bits/RefineFrame"));
const bitsEnabled = process.env.NEXT_PUBLIC_OMNI_BITS !== "off";

const receiptTone = (state: string) =>
  state === "completed"
    ? "ok"
    : state === "review"
      ? "warn"
      : ["failed", "revoked", "blocked"].includes(state)
        ? "bad"
        : "accent";

const windowLabel: Record<string, string> = {
  week: "This week · IST",
  day: "Last 24 hours",
  seven: "Last 7 days",
  all: "Any date",
};
import type { Quote, Receipt, Reply, Tool, Watch } from "../lib/services";
import {
  data,
  jobDefaults,
  type Data,
  type Result,
  type Row,
  type Search as JobSearch,
} from "../lib/services-search";
import styles from "./Services.module.css";

type Mode = "jobs" | "research" | "monid";
type Props = {
  id: string;
  query: string;
  mode: Mode;
  onResult: (
    title: string,
    rows: Row[],
    source: string,
    layout?: import("../lib/result-layout").Layout,
    design?: import("../lib/composition").Design,
    liveBoard?: BoardData,
  ) => void;
};
type Values = Record<string, string>;
type Snapshot = Result & { title: string };
const currency = (n: number) => "$" + n;
const date = (n: number) =>
  new Date(n).toLocaleString("en-GB", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }) + " IST";

async function api(
  id: string,
  body: Data,
  signal?: AbortSignal,
  progress?: (s: string) => void,
  preview?: Preview,
): Promise<Reply> {
  const publicSearch =
    hosted && (body.action === "jobs" || body.action === "research");
  const route = publicSearch
    ? "/api/search"
    : hosted
      ? "/api/monid"
      : "/api/services";
  const headers: Record<string, string> = hosted ? await authHeaders() : {};
  if (!publicSearch) {
    const key = "omni.service.owner";
    const owner = localStorage.getItem(key) || crypto.randomUUID();
    localStorage.setItem(key, owner);
    headers["X-Omni-Services"] = owner;
  }
  const res = await fetch(route, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
      Accept: progress ? "application/x-ndjson" : "application/json",
    },
    body: JSON.stringify(publicSearch ? body : { ...body, id }),
    signal,
  });
  if (
    progress &&
    res.ok &&
    res.headers.get("content-type")?.startsWith("application/x-ndjson")
  )
    return readServiceStream(res, progress, preview);
  const payload = await res.json();
  if (!res.ok) throw new Error(payload.error || "Unable to reach the service.");
  return payload;
}

function fields(q: Quote) {
  const groups =
    "grouped" in q && q.grouped
      ? Object.entries(data(q.inputSchema?.properties))
      : [["", q.inputSchema] as const];
  return groups.flatMap(([group, schema]) =>
    Object.entries(data(data(schema).properties)).map(([key, spec]) => {
      const name = group ? group + "." + key : key;
      const requiredKeys = data(schema).required;
      const field = data(spec);
      const required =
        Array.isArray(requiredKeys) && requiredKeys.includes(key);
      const type = String(field.type || "string");
      const choices = Array.isArray(field.enum)
        ? field.enum
        : type === "boolean"
          ? [true, false]
          : [];
      return { name, field, required, type, choices, group, key };
    }),
  );
}
function parseValues(q: Quote, values: Values) {
  const result = Object.create(null);
  for (const { name, type, required, choices, group, key } of fields(q)) {
    const v = Object.hasOwn(values, name) ? values[name] : "";
    if (!v.trim()) {
      if (required) throw Error("Enter " + name + " first.");
      continue;
    }
    let value: unknown = v;
    if (choices.length) value = choices.find((item) => String(item) === v);
    else if (type === "number" || type === "integer") value = Number(v);
    else if (type === "array" || type === "object") {
      try {
        value = JSON.parse(v);
      } catch {
        throw Error("Check the JSON in " + name + ".");
      }
    }
    const target = group ? (result[group] ??= Object.create(null)) : result;
    target[key] = value;
  }
  return result;
}
type FieldBinding = { quote: Quote; values: Values; set: (v: Values) => void };
const Inputs = createContext<FieldBinding | null>(null);
const Argument = defineComponent({
  name: "Argument",
  description: "One input from the inspected provider schema",
  props: z.object({ index: z.number().int().nonnegative() }),
  component: function ToolInput({ props }) {
    const { quote, values, set } = useContext(Inputs)!;
    const spec = fields(quote)[props.index];
    if (!spec) return null;
    const { name, field, type, required, choices } = spec;
    const value = Object.hasOwn(values, name) ? values[name] : "";

    const update = (v: string) => set({ ...values, [name]: v });
    return (
      <label key={name}>
        <FieldCaption
          label={
            (spec.group ? spec.key.replaceAll("_", " ") : name) +
            (required ? " *" : "")
          }
          kind={choices.length ? "choice" : type}
        />
        {choices.length ? (
          <select value={value} onChange={(e) => update(e.target.value)}>
            <option value="">Choose</option>
            {choices.map((c) => (
              <option key={String(c)} value={String(c)}>
                {String(c)}
              </option>
            ))}
          </select>
        ) : type === "array" || type === "object" ? (
          <textarea
            rows={3}
            value={value}
            placeholder={type === "array" ? '["term"]' : "{}"}
            onChange={(e) => update(e.target.value)}
          />
        ) : (
          <input
            type={type === "number" || type === "integer" ? "number" : "text"}
            value={value}
            onChange={(e) => update(e.target.value)}
          />
        )}
        {typeof field.description === "string" && (
          <small>{field.description}</small>
        )}
      </label>
    );
  },
});
const Parameters = defineComponent({
  name: "Parameters",
  props: z.object({ children: z.array(Argument.ref) }),
  description: "Monid inputs",
  component: ({ props, renderNode }) => (
    <div className="doc">{renderNode(props.children)}</div>
  ),
});
const inputLibrary = createLibrary({
  root: "Parameters",
  components: [Parameters, Argument],
});
function FormFields(binding: FieldBinding) {
  const ids = fields(binding.quote).map((_, i) => "arg" + i);
  if (!ids.length) return <small>No input fields required.</small>;
  const response = [
    "root = Parameters([" + ids.join(", ") + "])",
    ...ids.map((id, i) => id + " = Argument(" + i + ")"),
  ].join("\n");
  return (
    <Inputs.Provider value={binding}>
      <Renderer
        library={inputLibrary}
        response={response}
        publishObservability={false}
      />
    </Inputs.Provider>
  );
}

// Keep provider text and URLs out of the OpenUI program. Only validated
// local indexes cross the renderer boundary, including during partial replies.
const RunContext = createContext<{
  steps?: string[];
  source?: string;
  allRows?: Row[];
  column?: string;
  group?: string;
  select?: (column: string, group: string) => void;
  snapshot?: Snapshot;
  onResult?: Props["onResult"];
}>({});
const Stage = defineComponent({
  name: "Stage",
  description: "Progress reported by the running service",
  props: z.object({ index: z.number().int().nonnegative() }),
  component: function StageView({ props }) {
    const { steps, source } = useContext(RunContext);
    if (!steps?.[props.index]) return null;
    return props.index === steps.length - 1 ? (
      <div role="status" aria-live="polite">
        {bitsEnabled ? (
          <CallChip
            name={steps[props.index]}
            icon="search"
            argument={
              source && !steps[props.index].includes(source) ? source : ""
            }
            surfaceColor="var(--soft)"
            color="var(--ink)"
            progressColor="var(--accent)"
            status="running"
            progressOpacity={0}
          />
        ) : (
          <span className="status-chip" data-tone="accent">
            {steps[props.index]}
          </span>
        )}
      </div>
    ) : (
      <small className={`${styles.stage} inline-flex items-center gap-1.5`}>
        {bitsEnabled && (
          <StatusMark
            status="done"
            size={12}
            color="var(--accent)"
            doneColor="var(--accent)"
            strike={false}
          />
        )}
        <span>{steps[props.index]}</span>
      </small>
    );
  },
});
const RecordLink = defineComponent({
  name: "RecordLink",
  description: "Source record in the result preview",
  props: z.object({ index: z.number().int().nonnegative() }),
  component: function RecordView({ props }) {
    const row = useContext(RunContext).snapshot?.rows[props.index];
    if (!row) return null;
    return (
      <div className={styles.snippet}>
        {/^https:\/\//.test(row.URL || row.url) ? (
          <a href={row.URL || row.url} target="_blank" rel="noreferrer">
            {row.Title || row.title || row.URL || row.url} <ArrowUpRight />
          </a>
        ) : (
          Object.values(row)[0]
        )}
        {(row.Source || row.site_name) && (
          <small>{row.Source || row.site_name}</small>
        )}
      </div>
    );
  },
});
const SaveRecords = defineComponent({
  name: "SaveRecords",
  description: "Create an editable board from the completed read",
  props: z.object({ count: z.number().int().positive() }),
  component: function SaveView({ props }) {
    const { snapshot, onResult } = useContext(RunContext);
    if (!snapshot || snapshot.rows.length !== props.count || !onResult)
      return null;
    return (
      <button
        type="button"
        className="primary"
        onClick={() =>
          onResult(snapshot.title, snapshot.rows, snapshot.message)
        }
      >
        <Database aria-hidden="true" />
        Create board · {snapshot.rows.length}
      </button>
    );
  },
});
const RunView = defineComponent({
  name: "RunView",
  description: "A streaming read or a verified snapshot",
  props: z.object({
    children: z.array(z.union([Stage.ref, RecordLink.ref, SaveRecords.ref])),
  }),
  component: ({ props, renderNode }) => (
    <div className={styles.runView}>{renderNode(props.children)}</div>
  ),
});
const ExploreRecords = defineComponent({
  name: "ExploreRecords",
  description: "Explore a result column and narrow the linked board",
  props: z.object({}),
  component: function ExploreView() {
    const { allRows, column, group, select } = useContext(RunContext);
    if (!allRows || !select) return null;
    const fields = [
      ...new Set(allRows.flatMap((row) => Object.keys(row))),
    ].filter((key) => allRows.some((row) => row[key]));
    const key =
      column ||
      fields.find((field) => {
        const count = new Set(allRows.map((row) => row[field]).filter(Boolean))
          .size;
        return count > 1 && count < allRows.length;
      }) ||
      fields.find((field) =>
        /^(channel|author|source|publisher|site_name|brand|category)$/i.test(
          field,
        ),
      ) ||
      fields[0];
    if (!key) return null;
    const counts = new Map<string, number>();
    for (const row of allRows) {
      const value = row[key];
      if (value) counts.set(value, (counts.get(value) || 0) + 1);
    }
    const groups = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5);
    return (
      <div className="grid gap-2">
        <label>
          Group results by{" "}
          <select value={key} onChange={(e) => select(e.target.value, "")}>
            {fields.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
        {counts.size > groups.length && (
          <small>
            Top {groups.length} of {counts.size} groups
          </small>
        )}
        {groups.map(([value, count]) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === group}
            title={value}
            onClick={() => select(key, value === group ? "" : value)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              textAlign: "left",
              padding: "5px 8px",
              borderRadius: 6,
              background: value === group ? "var(--accent)" : "var(--soft)",
              color: value === group ? "white" : "var(--text)",
            }}
          >
            <span
              style={{
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                flex: 1,
              }}
            >
              {value}
            </span>
            <span style={{ width: "25%", display: "flex" }}>
              <span
                style={{
                  background: "currentColor",
                  height: 5,
                  borderRadius: 3,
                  width: (100 * count) / groups[0][1] + "%",
                }}
              />
            </span>
            {count}
          </button>
        ))}
        {group && (
          <button type="button" onClick={() => select(key, "")}>
            Show all {allRows.length} results
          </button>
        )}
      </div>
    );
  },
});
const runLibrary = createLibrary({
  root: "RunView",
  components: [RunView, Stage, RecordLink, SaveRecords, ExploreRecords],
});
function RunOutput(binding: React.ContextType<typeof RunContext>) {
  const { steps } = binding;
  const [[column, group], select] = useState(["", ""]);
  const allRows = binding.snapshot?.rows;
  const snapshot =
    group && binding.snapshot
      ? {
          ...binding.snapshot,
          rows: binding.snapshot.rows.filter((row) => row[column] === group),
        }
      : binding.snapshot;
  const statements = steps
    ? steps.map((_, i) => ["step" + i, "Stage(" + i + ")"])
    : (snapshot?.rows.slice(0, 3) ?? []).map((_, i) => [
        "record" + i,
        "RecordLink(" + i + ")",
      ]);
  if (!steps && allRows && allRows.length > 1)
    statements.unshift(["explore", "ExploreRecords()"]);
  if (!steps && snapshot?.rows.length)
    statements.push(["save", "SaveRecords(" + snapshot.rows.length + ")"]);
  if (!statements.length) return null;
  const response = [
    "root = RunView([" + statements.map(([id]) => id).join(", ") + "])",
    ...statements.map((pair) => pair.join(" = ")),
  ].join("\n");
  return (
    <RunContext.Provider
      value={{
        ...binding,
        snapshot,
        allRows,
        column,
        group,
        select: (key, value) => select([key, value]),
      }}
    >
      <Renderer
        response={response}
        library={runLibrary}
        isStreaming={!!steps}
        publishObservability={false}
      />
    </RunContext.Provider>
  );
}

export default function Services({ id, query, mode, onResult }: Props) {
  const [jobs, setJobs] = useState<JobSearch>(() => jobDefaults(query));
  const [term, setTerm] = useState(
    mode === "jobs"
      ? jobs.query
      : mode === "research"
        ? query
            .replace(
              /^(?:please\s+)?(?:research|find(?: sources)?|search|look up)\s+(?:for\s+|on\s+)?/i,
              "",
            )
            .trim()
        : query
            .replace(
              /^(?:(?:open|launch|start)\s+)?monid(?:\s+tools)?(?:\s+for)?[:\s]*/i,
              "",
            )
            .trim(),
  );
  const [monid, setMonid] = useState(mode === "monid");
  const [tools, setTools] = useState<Tool[]>();
  const [quote, setQuote] = useState<Quote>();
  const [values, setValues] = useState<Values>({});
  const [preview, setPreview] = useState<Data>();
  const [receipt, setReceipt] = useState<Receipt>();
  const [history, setHistory] = useState<Receipt[]>([]);
  const [watch, setWatch] = useState<Watch>();
  const [workerOnline, setWorkerOnline] = useState(false);
  const [result, setResult] = useState<Snapshot>();
  const [configured, setConfigured] = useState<boolean>();
  const [cap, setCap] = useState(0);
  const [error, setError] = useState("");
  const [steps, setSteps] = useState<string[]>([]);
  const busy = steps.at(-1) || "";
  const [lookingUp, setLookingUp] = useState(false);
  const [poll, setPoll] = useState(false);
  const [days, setDays] = useState(14);
  const pending = useRef<AbortController | null>(null);
  const counter = useRef(0);
  const automatic = useRef(false);
  const [live, setLive] = useState<{ frame: CanvasFrame; board: BoardData }>();
  const [liveSearch, setSearch] = useState("");

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      if (hosted && !monid) return;
      try {
        const status = await api(id, { action: "list" }, signal);
        if (signal?.aborted) return;
        setWatch(status.watch);
        setWorkerOnline(!!status.workerOnline);
        setConfigured(status.configured);
        setCap(status.cap ?? 0);
        setHistory(status.history ?? []);
      } catch (e) {
        if (!signal?.aborted) setError((e as Error).message);
      }
    },
    [id, monid],
  );
  useEffect(() => {
    const ctrl = new AbortController();
    const initial = setTimeout(() => void refresh(ctrl.signal), 0);
    const interval = hosted
      ? undefined
      : setInterval(() => void refresh(ctrl.signal), 60000);
    return () => {
      clearTimeout(initial);
      clearInterval(interval);
      ctrl.abort();
      pending.current?.abort();
    };
  }, [refresh]);
  const run = useCallback(
    async (label: string, body: Data) => {
      if (pending.current) return;
      const ctrl = new AbortController();
      pending.current = ctrl;
      setError("");
      setSteps([label]);
      if (body.action === "lookup") {
        setLookingUp(true);
        setReceipt(undefined);
        setLive(undefined);
        setSearch("");
      }
      try {
        const response = await api(
          id,
          body,
          ctrl.signal,
          (stage) => {
            if (!ctrl.signal.aborted)
              setSteps((prev) =>
                prev.at(-1) === stage ? prev : [...prev.slice(-5), stage],
              );
          },
          (frame) => {
            if (ctrl.signal.aborted || !automatic.current) return;
            const board = frame.rows
              ? makeBoard(frame.rows, "Monid", "table")
              : undefined;
            setLive((old) =>
              board ? { frame, board } : old ? { ...old, frame } : undefined,
            );
          },
        );
        if (ctrl.signal.aborted) return;
        if (response.receipt) {
          const r = response.receipt;
          setReceipt(r);
          setPoll(r.state === "pending" && counter.current < 20);
          if (r.state !== "review") setPreview(undefined);
          void refresh();
        }
        if (response.watch) setWatch(response.watch);
        if (response.tools) {
          setTools(response.tools);
          setQuote(undefined);
          setReceipt(undefined);
          setPreview(undefined);
        }
        if (response.quote) {
          setQuote(response.quote);
          setValues({});
          setReceipt(undefined);
          setPreview(undefined);
        }
        if (response.result)
          setResult({
            ...response.result,
            title:
              body.action === "jobs"
                ? String(body.query) + " · remote jobs"
                : String(body.query) + " · sources",
          });
        return response;
      } catch (e) {
        automatic.current = false;
        if (ctrl.signal.aborted)
          setError(
            body.action === "run"
              ? "Stopped waiting. Check receipts before running anything else."
              : "Stopped waiting.",
          );
        else setError((e as Error).message);
        setPoll(false);
        void refresh();
      } finally {
        pending.current = null;
        setSteps([]);
        setLookingUp(false);
      }
    },
    [id, refresh],
  );
  useEffect(() => {
    if (!hosted || mode !== "monid") return;
    const timer = setTimeout(() => {
      if (!takeLookup(id, query)) return;
      automatic.current = true;
      void run("Choosing a source", { action: "lookup", query });
    }, 0);
    return () => clearTimeout(timer);
  }, [id, mode, query, run]);
  useEffect(() => {
    if (!automatic.current || !receipt || receipt.state === "pending") return;
    automatic.current = false;
    if (receipt.state === "done" && receipt.rows.length) {
      onResult(
        term.slice(0, 70),
        receipt.rows,
        "Monid · " + receipt.provider + " · " + receipt.runId,
        receipt.layout ?? "Gallery",
        receipt.design,
        live
          ? {
              ...live.board,
              search: liveSearch,
              lookupNote: receipt.lookupNote,
            }
          : undefined,
      );
    }
    setLive(undefined);
  }, [receipt, onResult, term, live, liveSearch]);
  useEffect(() => {
    if (!receipt || !poll || busy) return;
    const handle = setTimeout(() => {
      counter.current++;
      void run("Checking run", { action: "check", op: receipt.op });
    }, 5000);
    return () => clearTimeout(handle);
  }, [receipt, poll, run, busy]);
  const useJobs =
    mode === "jobs" ||
    (mode === "monid" &&
      /\b(jobs?|roles?|vacanc(?:y|ies)|hiring)\b/i.test(term));
  const lookup = { query: term, window: jobs.window, limit: jobs.limit };
  function search(override?: Partial<JobSearch>) {
    const nextJobs = override ? { ...jobs, ...override } : jobs;
    if (override) setJobs(nextJobs);
    setPoll(false);
    void run(
      monid ? "Finding Monid tools" : "Checking both sources",
      monid
        ? { action: "discover", query: term }
        : useJobs
          ? {
              action: "jobs",
              query: term,
              window: nextJobs.window,
              limit: nextJobs.limit,
            }
          : { action: "research", query: term },
    );
  }
  async function review(q: Quote) {
    try {
      const input = parseValues(q, values);
      const reply = await run("Checking inputs", {
        action: "review",
        quote: q.id,
        input,
        asJobs:
          useJobs &&
          !(q.provider === "tinyfish" && q.endpoint === "/free/search"),
      });
      if (reply?.receipt?.state === "review") setPreview(input);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function board(snapshot: Snapshot, showEmptyActions = false) {
    const formatted = snapshot.message.replace(
      /\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z/g,
      (stamp) => date(Date.parse(stamp)),
    );
    if (snapshot.rows.length === 0) {
      return (
        <section
          role="status"
          aria-live="polite"
          className={`${styles.emptyResult ?? ""} empty-card`}
        >
          <div className="flex items-center gap-2 font-medium text-[var(--ink)]">
            <SearchX size={16} aria-hidden="true" />
            <span>No matching results</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <span className="status-chip" data-tone="muted">
              {snapshot.title}
            </span>
            {showEmptyActions && !monid && useJobs && (
              <span className="status-chip" data-tone="muted">
                {windowLabel[jobs.window] ?? jobs.window}
              </span>
            )}
          </div>
          <small>{formatted}</small>
          {showEmptyActions && (
            <div className={styles.row}>
              {!monid && useJobs && jobs.window !== "all" && (
                <button
                  type="button"
                  className="primary"
                  disabled={!!busy}
                  onClick={() => search({ window: "all" })}
                >
                  Search any date
                </button>
              )}
              {mode !== "monid" && !monid && (
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => setMonid(true)}
                >
                  Switch to Monid
                </button>
              )}
            </div>
          )}
        </section>
      );
    }
    return (
      <section className={styles.result}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong>{snapshot.title}</strong>
          <span className="badge-count tabular-nums">
            {snapshot.rows.length}{" "}
            {snapshot.rows.length === 1 ? "result" : "results"}
          </span>
        </div>
        <small>{formatted}</small>
        <RunOutput
          key={snapshot.message}
          snapshot={snapshot}
          onResult={onResult}
        />
      </section>
    );
  }
  return (
    <div className={styles.root}>
      {busy && (
        <div
          className={styles.row}
          data-air-service={steps.length > 1 ? "streaming" : "processing"}
        >
          <RunOutput
            steps={steps.slice(-2)}
            source={monid ? "Monid" : "Public sources"}
          />
          <button type="button" onClick={() => pending.current?.abort()}>
            Stop waiting
          </button>
        </div>
      )}
      {busy && lookingUp && (
        <section aria-label="Live canvas" className={styles.result}>
          {live ? (
            <ResultCanvas
              streaming
              board={{ ...live.board, search: liveSearch }}
              layout={live.frame.layout}
              custom
              proposal={live.frame.design}
              save={() => {}}
              switchView={() => {}}
              update={(delta) => {
                if (delta.search !== undefined) setSearch(delta.search);
                setLive((old) =>
                  old ? { ...old, board: { ...old.board, ...delta } } : old,
                );
              }}
            />
          ) : (
            <label>
              Filter incoming results
              <input
                type="search"
                placeholder="Search within results"
                value={liveSearch}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          )}
        </section>
      )}
      {mode !== "monid" && (
        <div className={styles.switcher}>
          <button
            type="button"
            disabled={!!busy}
            aria-pressed={!monid}
            onClick={() => setMonid(false)}
          >
            Public sources
          </button>
          <button
            type="button"
            disabled={!!busy}
            aria-pressed={monid}
            onClick={() => setMonid(true)}
          >
            Monid
          </button>
        </div>
      )}
      <fieldset hidden={lookingUp} disabled={!!busy}>
        <label>
          {monid
            ? "Describe the data you need"
            : useJobs
              ? "Remote role or keyword"
              : "Research topic"}
          <input
            value={term}
            maxLength={140}
            placeholder={
              monid
                ? "Find tools for public job listings"
                : useJobs
                  ? "Android"
                  : "Search terms"
            }
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.nativeEvent.isComposing &&
                term.trim().length >= 2
              ) {
                e.preventDefault();
                search();
              }
            }}
            onChange={(e) => {
              automatic.current = false;
              setTerm(e.target.value);
              if (monid) {
                setTools(undefined);
                setQuote(undefined);
                setPreview(undefined);
                setReceipt(undefined);
                setPoll(false);
              }
            }}
          />
        </label>
        {!monid && useJobs && (
          <div className={styles.row}>
            <label>
              Posted
              <select
                value={jobs.window}
                onChange={(e) =>
                  setJobs({
                    ...jobs,
                    window: e.target.value as JobSearch["window"],
                  })
                }
              >
                <option value="week">This week · IST</option>
                <option value="day">Last 24 hours</option>
                <option value="seven">Last 7 days</option>
                <option value="all">Any date</option>
              </select>
            </label>
            <label>
              Target
              <input
                min={1}
                max={100}
                type="number"
                value={jobs.limit || ""}
                onChange={(e) =>
                  setJobs({ ...jobs, limit: Number(e.target.value) })
                }
              />
            </label>
          </div>
        )}
        <small className={styles.hint}>
          {monid
            ? "Monid searches public data. Maximum per call " +
              currency(cap) +
              "."
            : useJobs
              ? "Jobicy and Remotive feeds (can lag 24 h). Verify eligibility at source."
              : "Wikipedia and Crossref article excerpts and publication records."}
        </small>
        {hosted && monid && (
          <small className={styles.hint}>
            Receipts last up to an hour. Save results to a board to keep them.
          </small>
        )}
        {monid && configured === false && (
          <div
            className={`${styles.statusBanner ?? ""} status-chip`}
            data-tone="warn"
          >
            {bitsEnabled && (
              <StatusMark
                status="cancelled"
                size={13}
                color="var(--muted)"
                strike={false}
              />
            )}
            <span>
              Monid disconnected · set MONID_API_KEY on the server to discover
              tools.
            </span>
          </div>
        )}
        <button
          type="button"
          className="primary"
          disabled={term.trim().length < 2 || (monid && configured === false)}
          onClick={() => search()}
        >
          <Search aria-hidden="true" />
          {monid
            ? "Discover tools"
            : useJobs
              ? "Search remote jobs"
              : "Find sources"}
        </button>
        {hosted && monid && configured && !quote && (
          <button
            type="button"
            onClick={async () => {
              setPoll(false);
              const reply = await run("Checking web search price and inputs", {
                action: "inspect",
                provider: "tinyfish",
                endpoint: "/free/search",
              });
              if (reply?.quote) setValues({ "queryParams.query": term.trim() });
            }}
          >
            Review web search
          </button>
        )}
      </fieldset>
      {poll && !busy && receipt && (
        <div className={styles.row}>
          {bitsEnabled ? (
            <Suspense
              fallback={
                <LatticeLoader
                  label="Provider running"
                  showTimer={false}
                  color="var(--accent)"
                  cellSize={5}
                  gap={2}
                  fontSize={12}
                />
              }
            >
              <RefineFrame
                width={200}
                aspectRatio="5 / 1"
                status="queued"
                labels={{ queued: "Provider running" }}
              >
                <span aria-hidden />
              </RefineFrame>
            </Suspense>
          ) : (
            <span role="status" className="status-chip" data-tone="accent">
              Provider running
            </span>
          )}
          <button type="button" onClick={() => setPoll(false)}>
            Stop waiting
          </button>
        </div>
      )}
      {error && (
        <div
          role="alert"
          className={`${styles.errorCard ?? ""} flex items-center gap-2 rounded-lg border border-[var(--bad)]/40 bg-[var(--base)] px-3 py-2 text-[13px] font-medium`}
          style={{ color: "var(--bad)" }}
        >
          <AlertCircle size={15} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
      {!monid && result && board(result, true)}
      {!hosted && !monid && useJobs && (
        <details open={watch?.active || undefined}>
          <summary>
            <CalendarClock aria-hidden="true" /> Weekday monitor
          </summary>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="status-chip"
              data-tone={workerOnline ? "ok" : "warn"}
            >
              {workerOnline ? "Worker online" : "Worker offline"}
            </span>
            <small className={styles.hint}>
              9 AM Asia/Kolkata · $0 · up to 300 distinct listings
            </small>
          </div>
          {!workerOnline && (
            <small>
              Saved schedules wait until you run npm run monitor on the host.
            </small>
          )}
          {watch && (
            <section>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>{watch.query}</strong>
                <span
                  className="status-chip"
                  data-tone={
                    watch.active ? (workerOnline ? "ok" : "warn") : "muted"
                  }
                >
                  {watch.active
                    ? workerOnline
                      ? "Active schedule"
                      : "Saved · paused"
                    : "Stopped"}
                </span>
              </div>
              <small>
                {watch.job} · {watch.limit} per check ·{" "}
                {watch.window === "seven"
                  ? "past 7 days"
                  : watch.window === "week"
                    ? "this week"
                    : watch.window === "day"
                      ? "past day"
                      : "all dates"}
              </small>
              {watch.active && (
                <small>
                  Next {date(watch.next)} · Ends {date(watch.until)}
                </small>
              )}
              {watch.last && <small>Last checked {date(watch.last)}</small>}
              <div className={styles.row}>
                <button type="button" onClick={() => refresh()}>
                  Refresh status
                </button>
                {watch.active && (
                  <button
                    type="button"
                    disabled={!!busy}
                    onClick={() =>
                      run("Stopping monitor", {
                        action: "stop",
                        job: watch.job,
                      })
                    }
                  >
                    <CircleStop aria-hidden="true" />
                    Stop monitor
                  </button>
                )}
              </div>
              {board({ ...watch, title: watch.query + " · saved matches" })}
            </section>
          )}
          {!watch?.active && (
            <div className={styles.row}>
              <label>
                Days
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={days || ""}
                  onChange={(e) => setDays(Number(e.target.value))}
                />
              </label>
              <button
                type="button"
                disabled={!!busy || term.trim().length < 2}
                onClick={() =>
                  run("Saving schedule", {
                    action: "schedule",
                    ...lookup,
                    days,
                  })
                }
              >
                Schedule checks
              </button>
            </div>
          )}
        </details>
      )}
      {monid && (
        <>
          {tools?.length === 0 && (
            <section
              role="status"
              aria-live="polite"
              className={`${styles.emptyResult ?? ""} empty-card`}
            >
              <div className="flex items-center gap-2 font-medium text-[var(--ink)]">
                <SearchX size={16} aria-hidden="true" />
                <span>No tools found</span>
              </div>
              <small>Try a more specific task description.</small>
              {mode !== "monid" && (
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => setMonid(false)}
                >
                  Switch to public sources
                </button>
              )}
            </section>
          )}
          {tools &&
            !quote &&
            tools.map((t) => (
              <button
                type="button"
                key={t.provider + t.endpoint}
                className={styles.tool}
                disabled={!!busy}
                onClick={() =>
                  run("Inspecting schema", {
                    action: "inspect",
                    provider: t.provider,
                    endpoint: t.endpoint,
                  })
                }
              >
                <strong>
                  {t.providerName} · {t.endpoint}
                </strong>
                <small>{t.description}</small>
                <span>
                  Inspect ·{" "}
                  {t.price
                    ? t.price.amount +
                      " " +
                      t.price.currency +
                      " " +
                      t.price.type.toLowerCase().replace("_", " ")
                    : "Check price"}
                </span>
              </button>
            ))}
          {quote && (
            <section>
              <div className={styles.row}>
                <strong>
                  {quote.providerName} · {quote.endpoint}
                </strong>
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => {
                    setQuote(undefined);
                    setPreview(undefined);
                    setReceipt(undefined);
                    setPoll(false);
                  }}
                >
                  Back to tools
                </button>
              </div>
              <small>
                {quote.price && (
                  <>
                    {quote.price.amount} {quote.price.currency}{" "}
                    {quote.price.type.toLowerCase().replace("_", " ")}{" "}
                    {quote.price.flatFee
                      ? " + " + quote.price.flatFee + " base"
                      : ""}{" "}
                    {quote.price.notes?.join(" ")}
                  </>
                )}{" "}
                {quote.notes?.join(" ")}
              </small>
              {quote.block && (
                <p
                  role="alert"
                  className={styles.errorCard}
                  style={{ color: "var(--bad)" }}
                >
                  {quote.block}
                </p>
              )}
              {!receipt && (
                <fieldset disabled={!!busy}>
                  <FormFields quote={quote} values={values} set={setValues} />
                  <button
                    type="button"
                    disabled={!!quote.block}
                    onClick={() => review(quote)}
                  >
                    <FileCheck2 aria-hidden="true" /> Review request
                  </button>
                </fieldset>
              )}
            </section>
          )}
          {receipt && (
            <section>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>
                  {receipt.provider} · {receipt.endpoint}
                </strong>
                <span
                  className={`${styles.receiptBadge ?? ""} status-chip`}
                  data-tone={receiptTone(receipt.state)}
                >
                  {receipt.state}
                </span>
              </div>
              <small>
                Operation {receipt.op} · {date(receipt.created)}
              </small>
              {receipt.runId && (
                <small>
                  Run {receipt.runId} {receipt.http && "· HTTP " + receipt.http}
                </small>
              )}
              {receipt.state === "review" ? (
                <>
                  {preview ? (
                    <>
                      <small>
                        Send once via Monid. Approval expires at{" "}
                        {date(receipt.expires)}.
                      </small>
                      <pre>{JSON.stringify(preview, null, 2)}</pre>
                      <button
                        type="button"
                        className="primary"
                        disabled={!!busy}
                        onClick={() => {
                          counter.current = 0;
                          void run("Submitting once", {
                            action: "run",
                            op: receipt.op,
                            input: preview,
                            approveUSD: receipt.quotedUSD,
                          });
                        }}
                      >
                        <Check aria-hidden="true" />
                        Approve once · {currency(receipt.quotedUSD)}
                      </button>
                    </>
                  ) : (
                    <p>Inspect and review again to send a new request.</p>
                  )}
                  <button
                    type="button"
                    disabled={!!busy}
                    onClick={() =>
                      run("Revoking", { action: "revoke", op: receipt.op })
                    }
                  >
                    Revoke
                  </button>
                </>
              ) : (
                <small>
                  {receipt.lookupNote && (
                    <span>
                      {receipt.lookupNote}
                      <br />
                    </span>
                  )}
                  Quote {currency(receipt.quotedUSD)} · Charge{" "}
                  {receipt.actualUSD === undefined
                    ? "unknown"
                    : currency(receipt.actualUSD)}
                </small>
              )}
              {receipt.rows.length ? (
                board({
                  ...receipt,
                  title:
                    receipt.provider + (useJobs ? " · jobs" : " · results"),
                  message:
                    "Monid · " +
                    receipt.provider +
                    " · " +
                    receipt.runId +
                    " · " +
                    receipt.message,
                })
              ) : (
                <p>{receipt.message}</p>
              )}
              {!poll &&
                ["pending", "sending", "unknown"].includes(receipt.state) && (
                  <button
                    type="button"
                    disabled={!!busy}
                    onClick={() => {
                      counter.current = 0;
                      void run("Reconciling", {
                        action: "check",
                        op: receipt.op,
                      });
                    }}
                  >
                    Check existing run
                  </button>
                )}
            </section>
          )}
          <details>
            <summary>Receipts · {history.length}</summary>
            <button type="button" onClick={() => refresh()}>
              Refresh receipts
            </button>
            {history.map((r) => (
              <button
                type="button"
                key={r.op}
                disabled={!!busy}
                onClick={() => {
                  setPreview(undefined);
                  setQuote(undefined);
                  void run("Opening receipt", { action: "open", op: r.op });
                }}
              >
                {r.provider} · {r.state} · {date(r.created)}
              </button>
            ))}
          </details>
        </>
      )}
    </div>
  );
}
