"use client";
import {
  createContext,
  useContext,
  memo,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import { defineComponent, createLibrary } from "@openuidev/react-lang";
import { Renderer } from "./Air";
import { z } from "zod";
import dynamic from "next/dynamic";
import { makeBoard, type BoardData } from "../lib/board";
const Mail = dynamic(() => import("./Mail"));
const Pages = dynamic(() => import("./Pages"));
const Developer = dynamic(() => import("./Developer"));
const Studio = dynamic(() => import("./Studio"));
const Simulation = dynamic(() => import("./Simulation"));
const Files = dynamic(() => import("./Files"));
const Form = dynamic(() => import("./Form"));
import { layouts, type Layout } from "../lib/result-layout";
const ResultCanvas = dynamic(() => import("./ResultCanvas"));
const Board = dynamic(() => import("./Board"));
const Room = dynamic(() => import("./Room"));
const Services = dynamic(() => import("./Services"));
import { calculate } from "../lib/local";
import {
  kinds,
  type Item,
  type Data,
  type Kind,
  download,
} from "../lib/workspace";
import {
  AlertCircle,
  ArrowDownToLine,
  FileText,
  ListChecks,
  Plus,
  RotateCcw,
} from "lucide-react";
import CountUp from "./bits/CountUp";
import SpringCheck from "./bits/SpringCheck";
import StatusMark from "./bits/StatusMark";
import WarmTooltip from "./bits/WarmTooltip";

const bitsEnabled = process.env.NEXT_PUBLIC_OMNI_BITS !== "off";

function canRollValue(raw: string | undefined): raw is string {
  if (!raw || !/^-?\d+(?:\.\d{1,6})?$/.test(raw)) return false;
  const num = Number(raw);
  return Number.isFinite(num) && Math.abs(num) < 1e12;
}
export type Host = {
  item: Item;
  source?: Item;
  patch: (d: Data, toSource?: boolean) => void;
  add: (k: Kind, d?: Data, link?: string, title?: string) => void;
  answer: (s: string) => void;
  compose?: (context: string) => string;
};
const Context = createContext<Host | null>(null);
const Inline = defineComponent({
  name: "InlineText",
  description: "Answer in place",
  props: z.object({ text: z.string() }),
  component: ({ props }) => <span>{props.text}</span>,
});
const Tool = defineComponent({
  name: "WorkspaceTool",
  description: "Interactive workspace view",
  props: z.object({ kind: z.enum(kinds) }),
  component: ({ props }) => <Body kind={props.kind} />,
});
const library = createLibrary({
  root: "WorkspaceTool",
  components: [Tool, Inline],
});
export function Answer({ text }: { text: string }) {
  return (
    <Renderer
      library={library}
      publishObservability={false}
      response={"root = InlineText(" + JSON.stringify(text) + ")"}
    />
  );
}
const ToolView = memo(function ToolView(props: Host) {
  if (!kinds.includes(props.item.kind))
    return (
      <div className="empty-card" role="alert">
        Unsupported tool. Keep this object and open it in a compatible version,
        or download a backup from Settings.
      </div>
    );
  return (
    <Context.Provider value={props}>
      <Renderer
        library={library}
        publishObservability={false}
        response={
          "root = WorkspaceTool(" + JSON.stringify(props.item.kind) + ")"
        }
      />
    </Context.Provider>
  );
});

// A keystroke or stream fragment should not rebuild unrelated tables and players.
// Keep their dispatchers current even while the rendered records are unchanged.
export default function Tools(props: Host) {
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });
  const handlers = useMemo<Pick<Host, "add" | "answer" | "patch" | "compose">>(
    () => ({
      compose: (context) =>
        latest.current.compose?.(context) ??
        "Open the editor to use these results.",
      patch: (...args) => latest.current.patch(...args),
      add: (...args) => latest.current.add(...args),
      answer: (...args) => latest.current.answer(...args),
    }),
    [],
  );
  return <ToolView item={props.item} source={props.source} {...handlers} />;
}
function Body({ kind }: { kind: Kind }) {
  const host = useContext(Context)!;
  const {
    item: { data: d },
    patch,
  } = host;
  const { item, source, add } = host;
  if (kind === "mail") return <Mail {...host} />;
  if (kind === "pages") return <Pages {...host} />;
  if (kind === "developer") return <Developer {...host} />;
  if (kind === "scene") return <Simulation {...host} />;
  if (kind === "studio") return <Studio {...host} />;
  if (kind === "files") return <Files {...host} />;
  if (kind === "form" || kind === "responses" || kind === "generated")
    return <Form {...host} />;
  if (kind === "room" || kind === "remote")
    return (
      <Room
        id={kind === "remote" ? source?.id || item.id : item.id}
        remote={kind === "remote"}
        query={String(d.query || "")}
        detach={() => add("remote", {}, item.id)}
      />
    );
  if (kind === "table" || kind === "inventory" || kind === "chart") {
    const chart = kind === "chart",
      board = (chart ? source?.data : d)?.board as BoardData;
    if (!board)
      return (
        <div className="empty-card">
          <p>Source unavailable. Undo the removal to restore it.</p>
        </div>
      );
    const layout = d.resultLayout as Layout;
    if (!chart && layouts.includes(layout) && layout !== "Table")
      return (
        <ResultCanvas
          layout={layout}
          key={JSON.stringify([d.custom, d.composition, layout])}
          proposal={d.composition}
          custom={!!d.custom}
          save={(composition) =>
            patch({
              composition,
              custom: true,
              board: { ...board, resultSettings: {} },
            })
          }
          board={board}
          update={(delta) => patch({ board: { ...board, ...delta } })}
          switchView={(resultLayout) => patch({ resultLayout, custom: false })}
          play={(query) => add("room", { query }, item.id, "Video")}
        />
      );
    return (
      <>
        {!chart && layout === "Table" && (
          <button
            type="button"
            className="ghost"
            onClick={() => patch({ resultLayout: "Gallery" })}
          >
            View as cards
          </button>
        )}
        <Board
          data={board}
          update={(data) => patch({ board: data }, chart)}
          chart={chart}
          link={() => add("chart", {}, item.id)}
          play={(url) => add("room", { query: url }, item.id, "Tutorial")}
        />
      </>
    );
  }
  if (kind === "jobs" || kind === "monid" || kind === "research")
    return (
      <Services
        id={item.id}
        query={String(d.query || "")}
        mode={kind}
        onResult={(title, rows, origin, layout, composition, liveBoard) =>
          add(
            "table",
            {
              ...(layout
                ? {
                    resultLayout: layout,
                    composition,
                    custom: layout !== "Table",
                  }
                : {}),
              board: liveBoard
                ? { ...liveBoard, source: origin }
                : makeBoard(
                    rows,
                    origin,
                    kind === "jobs" || (rows.length && "India" in rows[0])
                      ? "jobs"
                      : "table",
                  ),
            },
            item.id,
            title,
          )
        }
      />
    );
  if (kind === "calculator") {
    const expression = String(d.expression || "0+0"),
      parts = calculate(expression)?.parts;
    const a = String(d.a ?? parts?.[0] ?? ""),
      b = String(d.b ?? parts?.[2] ?? ""),
      op = String(d.op ?? parts?.[1] ?? "+");
    const result = calculate(
      parts ? (a && b ? a + op + b : "") : String(d.input ?? expression),
    );
    const val = result?.value.toString();
    const roll = bitsEnabled && canRollValue(val);
    const decimals = roll && val.includes(".") ? val.split(".")[1].length : 0;
    const resetBtn = (
      <button
        type="button"
        className="ghost"
        onClick={() =>
          patch({
            a: undefined,
            b: undefined,
            op: undefined,
            input: undefined,
          })
        }
      >
        <RotateCcw aria-hidden="true" />
        Reset
      </button>
    );
    return (
      <div className="calc flex flex-col gap-3">
        <div className="row between">
          <small className="font-mono tracking-[0.14em] text-[var(--muted)]">
            RESULT
          </small>
          {bitsEnabled ? (
            <WarmTooltip content="Restore original expression" size="sm">
              {resetBtn}
            </WarmTooltip>
          ) : (
            resetBtn
          )}
        </div>
        <output
          aria-live="polite"
          className="rounded-xl border border-[var(--line)] bg-[var(--base)] px-4 py-3 tabular-nums"
        >
          {roll ? (
            <CountUp
              to={Number(val)}
              from={Number(val)}
              decimals={decimals}
              duration={0.28}
              trigger="load"
              mode="roll"
              easing="expo"
            />
          ) : (
            (val ?? "—")
          )}
        </output>
        {parts ? (
          <div className="operands">
            <label>
              First number
              <input
                inputMode="decimal"
                className="tabular-nums"
                value={a}
                onChange={(e) => patch({ a: e.target.value })}
              />
            </label>
            <select
              aria-label="Operation"
              className="min-w-[58px] text-center font-medium"
              value={op}
              onChange={(e) => patch({ op: e.target.value })}
            >
              <option value="+">+</option>
              <option value="-">−</option>
              <option value="*">×</option>
              <option value="/">÷</option>
            </select>
            <label>
              Second number
              <input
                inputMode="decimal"
                className="tabular-nums"
                value={b}
                onChange={(e) => patch({ b: e.target.value })}
              />
            </label>
          </div>
        ) : (
          <label>
            Expression
            <input
              className="tabular-nums"
              value={String(d.input ?? expression)}
              onChange={(e) => patch({ input: e.target.value })}
            />
          </label>
        )}
        {!result && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-[var(--bad)]/40 bg-[var(--base)] px-3 py-2 text-[13px] font-medium"
            style={{ color: "var(--bad)" }}
          >
            <AlertCircle size={15} aria-hidden="true" />
            <span>Check the expression and any division by zero.</span>
          </div>
        )}
      </div>
    );
  }
  return <DocumentTool {...host} />;
}
function DocumentTool({ item, patch }: Host) {
  const mode = String(
      item.data.mode || (item.kind === "checklist" ? "Tasks" : "Source"),
    ),
    setMode = (mode: string) => patch({ mode });
  const body = String(item.data.body ?? ""),
    lines = body.split("\n");
  const taskIndexes = lines
    .map((line, i) => (line.trim() ? i : -1))
    .filter((i) => i >= 0);
  const doneCount = taskIndexes.filter((i) =>
    /^- \[x\]/i.test(lines[i]),
  ).length;
  const wordCount = body.trim() ? body.trim().split(/\s+/).length : 0;
  const toggleTask = (i: number, checked: boolean) => {
    const next = [...lines];
    next[i] =
      "- [" +
      (checked ? "x" : " ") +
      "] " +
      next[i].replace(/^(?:[-*] )?(?:\[[ xX]\] )?/, "");
    patch({ body: next.join("\n") });
  };
  const downloadBtn = (
    <button
      type="button"
      title="Download Markdown"
      aria-label="Download Markdown"
      className="ghost"
      onClick={() => download(item.title + ".md", body)}
    >
      <ArrowDownToLine aria-hidden="true" />
    </button>
  );
  return (
    <div className="doc">
      <div className="row between wrap gap-2">
        <div
          role="group"
          aria-label="Document view"
          className="inline-flex flex-wrap items-center gap-0.5 rounded-[11px] border border-[var(--line)] bg-[var(--base)] p-1"
        >
          {["Source", "Tasks", "Read"].map((n) => (
            <button
              type="button"
              className="ghost"
              aria-pressed={mode === n}
              key={n}
              onClick={() => setMode(n)}
            >
              {n}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          {mode === "Tasks" && taskIndexes.length > 0 ? (
            <span
              className="status-chip tabular-nums"
              data-tone={doneCount === taskIndexes.length ? "ok" : "muted"}
            >
              {bitsEnabled && doneCount === taskIndexes.length && (
                <StatusMark
                  status="done"
                  size={13}
                  color="var(--accent)"
                  doneColor="var(--accent)"
                  strike={false}
                />
              )}
              {doneCount} / {taskIndexes.length} done
            </span>
          ) : wordCount > 0 ? (
            <span className="badge-count tabular-nums">
              {wordCount} {wordCount === 1 ? "word" : "words"}
            </span>
          ) : null}
          {bitsEnabled ? (
            <WarmTooltip content="Download Markdown" size="sm">
              {downloadBtn}
            </WarmTooltip>
          ) : (
            downloadBtn
          )}
        </div>
      </div>
      {mode === "Source" ? (
        <textarea
          aria-label="Document"
          placeholder="Write a note or paste Markdown…"
          value={body}
          onChange={(e) => patch({ body: e.target.value })}
        />
      ) : mode === "Read" ? (
        body.trim() ? (
          <div className="prose flex flex-col gap-2 rounded-xl border border-[var(--line)] bg-[var(--base)] p-4">
            {lines.map((l, i) => {
              const trimmed = l.trim();
              if (!trimmed) return <div key={i} className="h-1" />;
              if (l.startsWith("### "))
                return (
                  <h4 key={i} className="mt-2 text-[14px] font-semibold">
                    {l.slice(4)}
                  </h4>
                );
              if (l.startsWith("## "))
                return (
                  <h3 key={i} className="mt-2 text-[16px] font-semibold">
                    {l.slice(3)}
                  </h3>
                );
              if (l.startsWith("#"))
                return (
                  <h2
                    key={i}
                    className="mt-1 border-b border-[var(--line)] pb-1 text-[18px] font-semibold"
                  >
                    {l.replace(/^#+ /, "")}
                  </h2>
                );
              if (/^[-*] \[[ xX]\] /.test(trimmed)) {
                const done = /^[-*] \[[xX]\] /.test(trimmed);
                return (
                  <div
                    key={i}
                    className={`flex items-start gap-2 text-[14px] ${done ? "line-through opacity-70" : ""}`}
                  >
                    <span
                      aria-hidden="true"
                      className="mt-0.5 text-[var(--accent)]"
                    >
                      {done ? "✓" : "○"}
                    </span>
                    <span>{trimmed.replace(/^[-*] \[[ xX]\] /, "")}</span>
                  </div>
                );
              }
              if (/^[-*] /.test(trimmed))
                return (
                  <div key={i} className="flex items-start gap-2 text-[14px]">
                    <span
                      aria-hidden="true"
                      className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]"
                    />
                    <span>{trimmed.slice(2)}</span>
                  </div>
                );
              return (
                <p key={i} className="m-0 text-[14px] leading-relaxed">
                  {l}
                </p>
              );
            })}
          </div>
        ) : (
          <div className="empty-card flex flex-col items-start gap-2 p-4">
            <div className="flex items-center gap-2 font-medium text-[var(--ink)]">
              <FileText size={16} aria-hidden="true" />
              <span>Nothing to read yet</span>
            </div>
            <small>Add text or Markdown in Source to preview it here.</small>
            <button type="button" onClick={() => setMode("Source")}>
              Open Source
            </button>
          </div>
        )
      ) : (
        <div className="flex flex-col gap-2">
          {taskIndexes.length > 0 && (
            <div
              role="progressbar"
              aria-label="Task completion"
              aria-valuemin={0}
              aria-valuemax={taskIndexes.length}
              aria-valuenow={doneCount}
              className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--soft)]"
            >
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-200"
                style={{
                  width: `${(100 * doneCount) / taskIndexes.length}%`,
                }}
              />
            </div>
          )}
          {taskIndexes.length > 0 ? (
            <div className="flex flex-col gap-1">
              {taskIndexes.map((i) => {
                const line = lines[i];
                const checked = /^- \[x\]/i.test(line);
                const text = line.replace(/^(?:[-*] )?(?:\[[ xX]\] )?/, "");
                return bitsEnabled ? (
                  <div
                    key={i}
                    className="rounded-lg border border-transparent px-2 py-0.5 hover:border-[var(--line)] hover:bg-[var(--base)]"
                  >
                    <SpringCheck
                      label={text}
                      checked={checked}
                      onChange={(next) => toggleTask(i, next)}
                      color="var(--ink)"
                      fillColor="var(--accent)"
                      checkColor="var(--bg)"
                      boxSize={18}
                      boxRadius={5}
                      fontSize={13}
                      strike="left"
                      className="w-full"
                    />
                  </div>
                ) : (
                  <label
                    key={i}
                    className="row rounded-lg px-2 py-1.5 hover:bg-[var(--base)]"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => toggleTask(i, e.target.checked)}
                    />
                    <span className={checked ? "line-through opacity-70" : ""}>
                      {text}
                    </span>
                  </label>
                );
              })}
            </div>
          ) : (
            <div className="empty-card flex flex-col items-start gap-1 p-4">
              <div className="flex items-center gap-2 font-medium text-[var(--ink)]">
                <ListChecks size={16} aria-hidden="true" />
                <span>No tasks yet</span>
              </div>
              <small>Type a task below and press Enter to start a list.</small>
            </div>
          )}
          <form
            className="flex items-center gap-2 pt-1"
            onSubmit={(e) => {
              e.preventDefault();
              const input = e.currentTarget.elements.namedItem(
                "task",
              ) as HTMLInputElement;
              if (input.value.trim())
                patch({
                  body:
                    (body ? body + "\n" : "") + "- [ ] " + input.value.trim(),
                });
              input.value = "";
            }}
          >
            <input
              aria-label="New task"
              name="task"
              placeholder="Add a task and press Enter"
            />
            <button type="submit" aria-label="Add task" className="shrink-0">
              <Plus size={15} aria-hidden="true" />
              Add
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
