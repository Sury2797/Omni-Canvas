"use client";
import { product } from "../lib/air";
import {
  createContext,
  useContext,
  useId,
  useCallback,
  useState,
  useEffect,
  useRef,
} from "react";
import { createLibrary, defineComponent } from "@openuidev/react-lang";
import { AirIcon, FieldCaption } from "./ContextIcon";
import { Renderer } from "./Air";
import { z } from "zod";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  ExternalLink,
  Link2,
  Plus,
  RefreshCw,
  TextCursorInput,
  Trash2,
} from "lucide-react";
import { ControlBit, Treatment } from "./Treatment";
import LatticeLoader from "./bits/LatticeLoader";
import StatusMark from "./bits/StatusMark";
import WarmTooltip from "./bits/WarmTooltip";
import ui from "./Form.module.css";
import dynamic from "next/dynamic";
const Transcriber = dynamic(() => import("./Transcriber"));
import { PublicLookup } from "./PublicLookup";
import { SeriesChart } from "./SeriesChart";
import { FunctionPlot } from "./FunctionPlot";

const bitsEnabled = process.env.NEXT_PUBLIC_OMNI_BITS !== "off";
import { effects, type Effect } from "../lib/effects";
import type { Host } from "./Tools";
import {
  activeBlocks,
  AnswerError,
  cleanAnswers,
  type Values,
  components,
  controlTypes,
  encode,
  field,
  fieldSchema,
  readProgram,
  interactive,
  interpolate,
  results,
  checkAnswers,
  type Block,
} from "../lib/program";
import { rebuildJson } from "../lib/structured";
import { type Data, uid, download } from "../lib/workspace";
import { makeBoard } from "../lib/board";
type RecordEntry = {
  id: string;
  time: string;
  fields: { label: string; value: string }[];
};
type History = { entries: RecordEntry[]; save: (rows: RecordEntry[]) => void };
type SearchActions = {
  saveNote: (body: string, title: string) => void;
  browse: (url: string) => void;
  saveRows: (rows: Record<string, string>[], title: string) => void;
  compose?: Host["compose"];
};
type State = {
  search?: SearchActions;
  numbers?: Record<string, number>;
  labels?: Record<string, string>;
  layout?: Record<string, string>;
  history?: History;
  draft?: boolean;
  validate?: () => void;
  invalid?: AnswerError;
  values: Values;
  change: (id: string, v: string) => void;
  error: (message: string) => void;
  guest?: boolean;
};
const Bindings = createContext<State | null>(null);
const Field = defineComponent({
  name: "Field",
  ...components.Field,
  component: function Control({ props: p, statementId: id = "" }) {
    const { values, change, error, invalid, layout } = useContext(Bindings)!,
      value = values[id] || "",
      issue = invalid?.fieldId === id ? invalid.message : "",
      issueId = useId();
    const fieldRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
      const group = fieldRef.current;
      if (!issue || !group) return;
      const first = group.querySelector<HTMLElement>(
        "input:not([type=hidden]), textarea, select, button:not(:disabled), [tabindex='0']",
      );
      (first || group).focus();
    }, [issue, invalid]);
    const validation = issue
      ? { "aria-invalid": true, "aria-describedby": issueId }
      : {};
    const input = {
      "data-statement": id,
      ...validation,
      required: p.required,
      value,
      onChange: (
        e: React.ChangeEvent<
          HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
        >,
      ) => change(id, e.target.value),
    };
    const title = p.label + (p.required ? " *" : "");
    const standard =
      p.kind === "checkbox" ? (
        <label className={ui.check}>
          <input
            {...validation}
            data-statement={id}
            type="checkbox"
            required={p.required}
            checked={value === "Yes"}
            onChange={(e) => change(id, e.target.checked ? "Yes" : "")}
          />
          <FieldCaption label={title} kind={p.kind} />
        </label>
      ) : (
        <label>
          <FieldCaption label={title} kind={p.kind} />
          {p.kind === "choice" ? (
            <select {...input}>
              <option value="">Choose…</option>
              {[...new Set(p.options.split("|").filter(Boolean))].map(
                (v, i) => (
                  <option key={i}>{v}</option>
                ),
              )}
            </select>
          ) : p.kind === "long" ? (
            <textarea rows={3} {...input} />
          ) : p.kind === "file" ? (
            <>
              <input
                {...validation}
                data-statement={id}
                aria-required={p.required}
                type="file"
                accept=".txt,.md"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  change(id, "");
                  if (!file) return;
                  if (file.size > 60000 || !/[.](txt|md)$/i.test(file.name)) {
                    error("Use a .txt or .md file up to 60 KB.");
                    return;
                  }
                  try {
                    const text = await file.text();
                    if (e.target.files?.[0] === file) change(id, text);
                  } catch {
                    error(
                      "This file couldn’t be read. Select a different file.",
                    );
                  }
                }}
              />
              {value && (
                <small>Text attached · {value.length} characters</small>
              )}
            </>
          ) : (
            <input
              {...input}
              type={p.kind}
              step={p.kind === "number" ? "any" : undefined}
            />
          )}
        </label>
      );
    return (
      <div
        className={ui.field}
        ref={fieldRef}
        data-field-id={id}
        data-compact={
          layout?.[id]
            ? layout[id] === "columns" && !["long", "file"].includes(p.kind)
            : !p.control && ["number", "date"].includes(p.kind)
        }
        tabIndex={-1}
      >
        {p.control && bitsEnabled ? (
          <ControlBit
            name={p.control}
            options={p.options}
            label={title}
            value={value}
            change={(v) => change(id, v)}
            fallback={standard}
          />
        ) : (
          standard
        )}
        {issue && (
          <div id={issueId} role="alert" className={ui.issue}>
            <AlertCircle size={15} aria-hidden="true" />
            {issue}
          </div>
        )}
      </div>
    );
  },
});
const TextBlock = defineComponent({
  name: "TextBlock",
  ...components.TextBlock,
  component: function Heading({ props }) {
    const guest = useContext(Bindings)?.guest;
    const effect = props.effect;
    if (
      !effect ||
      (guest && ["action", "deck", "media"].includes(effects[effect]))
    )
      return <p>{props.text}</p>;
    return <Treatment name={effect} text={props.text} />;
  },
});
const numberFormat = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 6,
  maximumSignificantDigits: 10,
});
function numericState(blocks: Block[], values: Values) {
  let group = "";
  const layout: Record<string, string> = {};
  for (const b of blocks) {
    if (b.type === "Section") group = b.props.layout;
    layout[b.id] = group;
  }
  return {
    layout,
    numbers: results(blocks, values),
    labels: Object.fromEntries(
      blocks.flatMap((b) =>
        b.type === "Field" || b.type === "Formula"
          ? [[b.id, b.props.label]]
          : [],
      ),
    ),
  };
}
const Formula = defineComponent({
  name: "Formula",
  ...components.Formula,
  component: function Computed({ props, statementId: id = "" }) {
    const { numbers, labels } = useContext(Bindings)!;
    const value = numbers?.[id];
    const formula = props.expression.replace(
      /[a-zA-Z_]\w*/g,
      (k) => labels?.[k] ?? k,
    );
    return (
      <details className={ui.calculation}>
        <summary className={ui.result}>
          <b>
            <FieldCaption label={props.label} kind="formula" />
          </b>
          <output aria-label={props.label} data-invalid={Number.isNaN(value)}>
            {value === undefined
              ? "—"
              : Number.isFinite(value)
                ? numberFormat.format(value)
                : "Check inputs"}
          </output>
        </summary>
        <small>{formula}</small>
      </details>
    );
  },
});
const Plot = defineComponent({
  name: "Plot",
  ...components.Plot,
  component: function Curve({ props }) {
    const { numbers = {} } = useContext(Bindings)!;
    return <FunctionPlot spec={props} numbers={numbers} />;
  },
});
const Transcript = defineComponent({
  name: "Transcript",
  ...components.Transcript,
  component: function Speech({ props }) {
    const state = useContext(Bindings);
    return !state || state.draft || state.guest ? (
      <strong>{props.label}</strong>
    ) : (
      <Transcriber
        label={props.label}
        compose={state.search?.compose}
        saveNote={state.search?.saveNote}
      />
    );
  },
});
const Lookup = defineComponent({
  name: "Lookup",
  ...components.Lookup,
  component: function Search({ props }) {
    const state = useContext(Bindings);
    return !state || state.draft || state.guest ? (
      <strong>
        {props.label} · {props.query}
      </strong>
    ) : (
      <PublicLookup
        key={JSON.stringify([props.source, props.query])}
        {...props}
        bound={
          props.query.startsWith("{")
            ? (state.values[props.query.slice(1, -1)] ?? "")
            : undefined
        }
        {...state.search}
      />
    );
  },
});
const Border = defineComponent({
  name: "Border",
  ...components.Border,
  component: ({ props }) => (
    <h3
      className={ui.section}
      style={{
        borderTop:
          (props.style === "double" ? "3px" : "1px") +
          " " +
          props.style +
          " var(--line-strong)",
        paddingTop: "0.65rem",
      }}
    >
      {props.label}
    </h3>
  ),
});
const Chart = defineComponent({
  name: "Chart",
  ...components.Chart,
  component: function Series({ props }) {
    const { numbers, labels } = useContext(Bindings)!;
    return <SeriesChart {...props} numbers={numbers} labels={labels} />;
  },
});
const Bars = defineComponent({
  name: "Bars",
  ...components.Bars,
  component: function Comparison({ props }) {
    const { numbers, labels } = useContext(Bindings)!;
    const ids = props.references.split("|");
    const scale =
      Math.max(
        ...ids
          .map((id) => Math.abs(numbers?.[id] ?? 0))
          .filter(Number.isFinite),
      ) || 1;
    return (
      <figure className={ui.chart}>
        <figcaption>{props.label}</figcaption>
        {ids.map((id) => {
          const n = numbers?.[id];
          return (
            <div key={id}>
              <div className="row between">
                <span>{labels?.[id]}</span>
                <strong>
                  {n !== undefined && Number.isFinite(n)
                    ? numberFormat.format(n)
                    : "—"}
                </strong>
              </div>
              <div className={ui.track}>
                <div
                  data-negative={Number(n) < 0}
                  style={{
                    transform:
                      "scaleX(" +
                      (n && Number.isFinite(n) ? Math.abs(n) / scale : 0) +
                      ")",
                  }}
                />
              </div>
            </div>
          );
        })}
      </figure>
    );
  },
});
const Section = defineComponent({
  name: "Section",
  ...components.Section,
  component: ({ props }) => <h3 className={ui.section}>{props.label}</h3>,
});
const percentage = new Intl.NumberFormat(undefined, {
  style: "percent",
  maximumFractionDigits: 1,
});
const Meter = defineComponent({
  name: "Meter",
  ...components.Meter,
  component: function Gauge({ props }) {
    const { numbers = {} } = useContext(Bindings)!;
    const amount = numbers[props.value],
      target = numbers[props.target] ?? Number(props.target);
    const known =
      Number.isFinite(amount) && Number.isFinite(target) && target > 0;
    const fraction = known ? amount / target : 0;
    const ratio = Math.max(0, Math.min(1, fraction));
    return (
      <div className={ui.gauge}>
        <div className="row between">
          <span>{props.label}</span>
          <strong>
            {known
              ? percentage.format(fraction)
              : Number.isFinite(target) && target <= 0
                ? "Use a positive target"
                : "—"}
          </strong>
        </div>
        <div
          aria-label={props.label}
          role="meter"
          aria-valuenow={ratio * 100}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuetext={
            known
              ? numberFormat.format(amount) +
                " / " +
                numberFormat.format(target)
              : "Waiting for valid inputs"
          }
          className={ui.track}
        >
          <div style={{ transform: "scaleX(" + ratio + ")" }} />
        </div>
        {known && (
          <small>
            {numberFormat.format(amount)} / {numberFormat.format(target)}
          </small>
        )}
      </div>
    );
  },
});
const Compose = defineComponent({
  name: "Compose",
  ...components.Compose,
  component: function TextOutput({ props }) {
    const { values, numbers = {}, draft, error } = useContext(Bindings)!;
    const text = interpolate(props.pattern, values, numbers);
    const [copied, setCopied] = useState("");
    return (
      <div className={ui.composed}>
        <div className="row between">
          <b>{props.label}</b>
          {!draft && (
            <button
              type="button"
              aria-label={"Copy " + props.label}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(text);
                  setCopied(text);
                } catch {
                  error("Clipboard unavailable. Select the text to copy it.");
                }
              }}
            >
              <Copy size={14} />
              {copied === text ? "Copied" : "Copy"}
            </button>
          )}
        </div>
        <output aria-label={props.label}>{text}</output>
      </div>
    );
  },
});
const Log = defineComponent({
  name: "Log",
  ...components.Log,
  component: function Journal({ props }) {
    const {
      history,
      values,
      numbers = {},
      labels = {},
      validate,
      error,
    } = useContext(Bindings)!;
    const [removing, setRemoving] = useState("");
    const entries = history?.entries ?? [];
    function save() {
      if (!history) return;
      try {
        validate?.();
        const fields = props.references.split("|").flatMap((id) => {
          if (!labels[id]) return [];
          if (Object.hasOwn(numbers, id) && !Number.isFinite(numbers[id]))
            throw Error("Check the inputs for " + labels[id] + ".");
          const value = Object.hasOwn(numbers, id)
            ? String(numbers[id])
            : values[id]?.trim();
          return value ? [{ label: labels[id], value }] : [];
        });
        if (!fields.length) throw Error("Enter a value before saving.");
        if (entries.length >= 200)
          throw Error(
            "This log is full. Download your entries before removing any.",
          );
        history.save([
          { id: uid(), time: new Date().toISOString(), fields },
          ...entries,
        ]);
        error("");
      } catch (e) {
        error(
          e instanceof Error ? e.message : "Check your inputs before saving.",
        );
      }
    }
    return (
      <div className={ui.log}>
        <div className="row between">
          <button
            type="button"
            className="primary"
            disabled={!history}
            onClick={save}
          >
            <Plus size={16} />
            {props.label}
          </button>
          {entries.length > 0 && (
            <button
              type="button"
              onClick={() =>
                download(
                  "entries.json",
                  new Blob([JSON.stringify(entries, null, 2)], {
                    type: "application/json",
                  }),
                )
              }
            >
              <Download size={15} />
              Download
            </button>
          )}
        </div>
        {history && (
          <small role="status">
            {entries.length
              ? entries.length +
                (entries.length === 1 ? " entry" : " entries") +
                " in this canvas"
              : "Save a snapshot to this canvas"}
          </small>
        )}
        {entries.map((row) => (
          <div key={row.id} className={ui.entry}>
            <div className="row between">
              <time dateTime={row.time}>
                {new Date(row.time).toLocaleString()}
              </time>
              {removing === row.id ? (
                <div className="row">
                  <button type="button" onClick={() => setRemoving("")}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      history?.save(entries.filter((e) => e.id !== row.id));
                      setRemoving("");
                    }}
                  >
                    Remove entry
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  aria-label="Remove saved entry"
                  onClick={() => setRemoving(row.id)}
                >
                  <Trash2 size={15} />
                </button>
              )}
            </div>
            <dl>
              {row.fields.map((cell, i) => (
                <div key={i}>
                  <dt>{cell.label}</dt>
                  <dd>{cell.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    );
  },
});
const Sheet = defineComponent({
  name: "Sheet",
  props: z.object({
    children: z.array(
      z.union([
        Field.ref,
        TextBlock.ref,
        Formula.ref,
        Chart.ref,
        Transcript.ref,
        Lookup.ref,
        Border.ref,
        Bars.ref,
        Plot.ref,
        Section.ref,
        Meter.ref,
        Compose.ref,
        Log.ref,
      ]),
    ),
  }),
  description: "An ordered set of controls",
  component: ({ props, renderNode }) => (
    <div className={"doc " + ui.sheet}>{renderNode(props.children)}</div>
  ),
});
const library = createLibrary({
  root: "Sheet",
  components: [
    Sheet,
    Field,
    TextBlock,
    Formula,
    Bars,
    Chart,
    Transcript,
    Lookup,
    Border,
    Plot,
    Section,
    Meter,
    Compose,
    Log,
  ],
});
export function DraftFields({
  previous,
  code,
  values,
  update,
}: {
  code: string;
  values: Values;
  update?: (next: Values) => void;
  previous?: string;
}) {
  const blocks = activeBlocks(code, values);
  const before = previous
    ? new Map(readProgram(previous).map((b) => [b.id, JSON.stringify(b)]))
    : undefined;
  const changes = before
    ? blocks.filter((b) => before.get(b.id) !== JSON.stringify(b))
    : blocks;
  const shown = changes.length ? changes : blocks;
  return (
    <fieldset
      disabled={!update}
      className="draft-fields"
      onCompositionStart={(e) => {
        (e.target as HTMLElement).dataset.composing = "";
      }}
      onCompositionEnd={(e) => {
        delete (e.target as HTMLElement).dataset.composing;
      }}
      onBlur={(e) => {
        delete (e.target as HTMLElement).dataset.composing;
      }}
    >
      <legend>
        {update && blocks.some((b) => b.type === "Field")
          ? "Start filling in while the rest loads"
          : update
            ? "Preview"
            : changes.length
              ? "Proposed changes"
              : "Updated order"}
      </legend>
      <Bindings.Provider
        value={{
          ...numericState(blocks, values),
          draft: true,
          values,
          change: (id, value) =>
            update?.(cleanAnswers(code, { ...values, [id]: value })),
          error: () => {},
        }}
      >
        <Renderer
          response={encode(shown)}
          isStreaming={true}
          library={library}
          publishObservability={false}
        />
      </Bindings.Provider>
    </fieldset>
  );
}
type Reply = {
  id: string;
  status: string;
  created: number;
  answers: Values;
  labels: Values;
};
async function api(action: string, data: Data) {
  const headers: Values = { "Content-Type": "application/json" };
  if (action !== "submit" && action !== "view") {
    const key = "omni.forms.owner",
      owner = localStorage.getItem(key) || uid();
    localStorage.setItem(key, owner);
    headers["x-omni-owner"] = owner;
  }
  const response = await fetch("/api/forms", {
    method: "POST",
    headers,
    body: JSON.stringify({ ...data, action }),
  });
  if (!response.ok)
    throw Error(
      "Check your answers or link. It may have expired or been revoked.",
    );
  return response.json();
}
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Unable to complete this action.";
function FormView({
  search,
  history,
  code,
  title,
  values,
  update,
  token,
  saved,
  saveStep,
}: {
  search?: SearchActions;
  history?: History;
  saved?: number;
  title?: string;
  saveStep?: (n: number) => void;
  code: string;
  values: Values;
  update: (v: Values) => void;
  token?: string;
}) {
  const [review, setReview] = useState(""),
    [invalid, setInvalid] = useState<AnswerError>(),
    [error, setError] = useState(""),
    [receipt, setReceipt] = useState(""),
    [busy, setBusy] = useState(false);
  const nonce = useRef("");
  const visible = activeBlocks(code, values).filter(
    (b, i, list) =>
      !(
        i === 0 &&
        list.length > 1 &&
        b.type === "TextBlock" &&
        !b.props.effect &&
        b.props.text.trim() === title
      ),
  );
  const fields = visible.filter((b) => b.type === "Field");
  const calculator = !token && interactive(visible);
  const pages =
    visible.length >= 6 && fields.length === visible.length
      ? Math.ceil(fields.length / 3)
      : 1;
  const [local, move] = useState(0),
    step = saved ?? local,
    go = saveStep || move;
  const current = Math.min(step, pages - 1);
  const screen =
    pages > 1
      ? encode(visible.slice(current * 3, current * 3 + 3))
      : encode(visible);
  const formRef = useRef<HTMLDivElement>(null);
  const focusNext = useRef(false);
  useEffect(() => {
    if (!focusNext.current) return;
    focusNext.current = false;
    const form = formRef.current;
    if (!form) return;
    (form.querySelector<HTMLElement>("h2, h3, [data-step]") || form).focus();
  }, [current, review, receipt]);
  function navigate(next: number) {
    focusNext.current = true;
    setInvalid(undefined);
    setError("");
    go(next);
  }
  function advance() {
    try {
      if (current < pages - 1) {
        const group = structuredClone(
          visible.slice(current * 3, current * 3 + 3),
        );
        for (const field of group) {
          if (field.type === "Field") delete field.props.condition;
        }
        const page = encode(group);
        checkAnswers(page, cleanAnswers(page, values));
        navigate(current + 1);
      } else {
        checkAnswers(code, values);
        focusNext.current = true;
        setReview(code);
        setError("");
        setInvalid(undefined);
      }
    } catch (e) {
      if (!(e instanceof AnswerError)) return setError(message(e));
      const index = fields.findIndex((field) => field.id === e.fieldId);
      if (pages > 1 && index >= 0) go(Math.floor(index / 3));
      setInvalid(e);
      setError("");
    }
  }
  async function submit() {
    if (!token || busy) return;
    setBusy(true);
    try {
      const result = await api("submit", {
        token,
        nonce: (nonce.current ||= uid()),
        values: checkAnswers(code, values),
      });
      focusNext.current = true;
      setReceipt(result.status + " · " + result.id);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  if (receipt)
    return (
      <div
        ref={formRef}
        role="status"
        aria-live="polite"
        className="doc rounded-xl border border-[var(--line)] bg-[var(--base)] p-4"
      >
        <div className="flex items-center gap-2">
          {bitsEnabled ? (
            <StatusMark
              status="done"
              size={22}
              color="var(--accent)"
              doneColor="var(--accent)"
              strike={false}
            />
          ) : (
            <CheckCircle2
              size={20}
              aria-hidden="true"
              style={{ color: "var(--accent)" }}
            />
          )}
          <h2 tabIndex={-1}>Response saved</h2>
        </div>
        <p className="font-mono text-[12px]">{receipt}</p>
        <button
          type="button"
          className="self-start"
          onClick={() => {
            nonce.current = "";
            setReceipt("");
            setReview("");
            navigate(0);
            update({});
          }}
        >
          New response
        </button>
      </div>
    );
  return (
    <div className={"doc " + ui.form} ref={formRef} tabIndex={-1}>
      {review === code ? (
        <>
          <h3 tabIndex={-1}>Review response</h3>
          <div className="flex flex-col divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--base)] px-3">
            {fields.map((b) => (
              <p key={b.id} className="m-0 py-2.5 text-[14px]">
                <b>{b.props.label}</b> · {values[b.id] || "—"}
              </p>
            ))}
          </div>
          <div className={ui.actions}>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                focusNext.current = true;
                setReview("");
                setError("");
              }}
            >
              Edit
            </button>
            {token ? (
              <button
                type="button"
                className="primary"
                disabled={busy}
                onClick={submit}
              >
                {bitsEnabled && busy && (
                  <StatusMark status="running" size={14} color="var(--bg)" />
                )}
                {busy ? "Saving…" : "Submit response"}
              </button>
            ) : (
              <span className="status-chip" data-tone="muted">
                Preview only · create a link to collect responses
              </span>
            )}
          </div>
        </>
      ) : (
        <>
          {pages > 1 && (
            <div className={ui.progress}>
              <div className="flex items-center justify-between text-[12px] text-[var(--muted)]">
                <span className="tabular-nums" tabIndex={-1} data-step="">
                  Step {current + 1} of {pages}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Form progress"
                aria-valuemin={1}
                aria-valuemax={pages}
                aria-valuenow={current + 1}
                className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--soft)]"
              >
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-200"
                  style={{ width: `${((current + 1) / pages) * 100}%` }}
                />
              </div>
            </div>
          )}
          <Bindings.Provider
            value={{
              ...numericState(visible, values),
              search,
              history,
              validate: () => {
                try {
                  checkAnswers(code, values);
                } catch (e) {
                  if (e instanceof AnswerError) setInvalid(e);
                  throw e;
                }
              },
              values,
              invalid,
              change: (id, v) => {
                setError("");
                setInvalid(undefined);
                update(cleanAnswers(code, { ...values, [id]: v }));
              },
              error: setError,
              guest: !!token,
            }}
          >
            <Renderer
              response={screen}
              library={library}
              publishObservability={false}
            />
          </Bindings.Provider>
          {!!fields.length && !calculator && (
            <div className={ui.actions}>
              {current > 0 && (
                <button type="button" onClick={() => navigate(current - 1)}>
                  <ArrowLeft aria-hidden="true" /> Back
                </button>
              )}
              <button type="button" className="primary" onClick={advance}>
                {current < pages - 1 ? "Continue" : "Review"}
                <ArrowRight aria-hidden="true" />
              </button>
            </div>
          )}
        </>
      )}
      {error && (
        <div
          role="alert"
          aria-live="polite"
          className="flex items-center gap-2 rounded-lg border border-[var(--bad)]/40 bg-[var(--base)] px-3 py-2 text-[13px] font-medium"
          style={{ color: "var(--bad)" }}
        >
          <AlertCircle size={15} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
export function GuestForm() {
  const [code, setCode] = useState(""),
    [token, setToken] = useState(""),
    [values, setValues] = useState<Values>({}),
    [error, setError] = useState("");
  useEffect(() => {
    const key = location.hash.slice(1);
    api("view", { token: key })
      .then((d) => {
        setToken(key);
        setCode(d.code);
      })
      .catch((e) => setError(message(e)));
  }, []);
  return (
    <main className="guest">
      <section className="doc">
        <h2>{product} · Response form</h2>
        {error ? (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-[var(--bad)]/40 bg-[var(--base)] px-3 py-2 text-[13px] font-medium"
            style={{ color: "var(--bad)" }}
          >
            <AlertCircle size={15} aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : code ? (
          <FormView
            values={values}
            update={setValues}
            code={code}
            token={token}
          />
        ) : bitsEnabled ? (
          <LatticeLoader
            label="Checking link…"
            showTimer={false}
            color="var(--accent)"
            cellSize={5}
            gap={2}
            fontSize={13}
          />
        ) : (
          <p role="status" aria-live="polite">
            Checking link…
          </p>
        )}
      </section>
    </main>
  );
}
function Responses({ id, add }: { id: string; add: Host["add"] }) {
  const [rows, setRows] = useState<Reply[]>([]),
    [loading, setLoading] = useState(true),
    [failed, setFailed] = useState(false),
    [status, setStatus] = useState("Loading…");
  const refresh = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const result = await api("list", { id });
      setRows(result.rows);
      setStatus(
        result.rows.length +
          (result.rows.length === 1 ? " response" : " responses") +
          " · up to 500 shown",
      );
    } catch (e) {
      setFailed(true);
      setStatus(message(e));
    } finally {
      setLoading(false);
    }
  }, [id]);
  useEffect(() => {
    const timer = setTimeout(refresh, 0);
    return () => clearTimeout(timer);
  }, [refresh]);
  const data = rows.map((r) => ({
    ID: r.id,
    Status: r.status,
    Submitted: new Date(r.created).toISOString(),
    ...Object.fromEntries(
      Object.entries(r.answers).map(([k, v]) => [
        r.labels[k] + " (" + k + ")",
        v,
      ]),
    ),
  }));
  return (
    <div className="doc">
      <div className="row wrap gap-2">
        <button type="button" onClick={refresh}>
          <RefreshCw size={14} aria-hidden="true" />
          Refresh
        </button>
        <button
          type="button"
          disabled={!rows.length}
          onClick={() =>
            add(
              "table",
              { board: makeBoard(data, "Private response snapshot", "table") },
              id,
              "Responses copy",
            )
          }
        >
          Open table copy
        </button>
        <button
          type="button"
          disabled={!rows.length}
          onClick={() =>
            download("responses.json", JSON.stringify(data, null, 2))
          }
        >
          JSON
        </button>
      </div>
      {loading ? (
        bitsEnabled ? (
          <LatticeLoader
            label="Loading responses…"
            showTimer={false}
            color="var(--accent)"
            cellSize={5}
            gap={2}
            fontSize={13}
          />
        ) : (
          <p role="status" aria-live="polite">
            {status}
          </p>
        )
      ) : failed ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-[var(--bad)]/40 bg-[var(--base)] px-3 py-2 text-[13px] font-medium"
          style={{ color: "var(--bad)" }}
        >
          <AlertCircle size={15} aria-hidden="true" />
          <span>{status}</span>
        </div>
      ) : (
        <span
          role="status"
          aria-live="polite"
          className="status-chip self-start tabular-nums"
          data-tone={rows.length ? "accent" : "muted"}
        >
          {status}
        </span>
      )}
      {!loading && !failed && rows.length === 0 && (
        <div className="empty-card p-4">
          <p className="font-medium text-[var(--ink)]">No responses yet</p>
          <small>
            Create a form link in Share to start collecting replies.
          </small>
        </div>
      )}
      {rows.map((r) => (
        <details
          key={r.id}
          className="rounded-xl border border-[var(--line)] bg-[var(--base)] px-3 py-2 transition-colors hover:border-[var(--accent)]/50"
        >
          <summary className="text-[13px] font-medium">
            {r.status} · {new Date(r.created).toLocaleString()}
          </summary>
          <div className="mt-2 flex flex-col gap-1 border-t border-[var(--line)] pt-2">
            {Object.entries(r.answers).map(([k, v]) => (
              <p key={k} className="m-0 text-[13px]">
                <b>{r.labels[k]}</b> · {v}
              </p>
            ))}
          </div>
        </details>
      ))}
    </div>
  );
}
const fieldStyles = Object.keys(controlTypes) as (keyof typeof controlTypes)[];
const styles = (Object.keys(effects) as Effect[])
  .filter((k) => effects[k] !== "input")
  .sort();

function VisualEditor({
  block,
  edit,
}: {
  block: Extract<Block, { type: "TextBlock" }>;
  edit: (blocks: Block[]) => void;
}) {
  const { text, effect } = block.props;
  const family = effect && effects[effect];

  function save(title: string, next?: Effect) {
    edit([
      {
        ...block,
        props: next ? { text: title, effect: next } : { text: title },
      },
    ]);
  }
  return (
    <div className="doc visual-editor">
      <div className="rounded-xl border border-[var(--line)] bg-[var(--base)] p-3">
        <Renderer
          response={encode([block])}
          library={library}
          publishObservability={false}
        />
      </div>
      <div className="visual-settings rounded-xl border border-[var(--line)] bg-[var(--base)] p-3">
        <label>
          Text
          <input
            key={text}
            maxLength={effect ? 100 : 1600}
            defaultValue={text}
            onBlur={(e) => {
              const draft = e.currentTarget.value;
              if (!draft.trim()) e.currentTarget.value = text;
              else if (draft !== text) save(draft, effect);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Escape") {
                e.stopPropagation();
                e.currentTarget.value = text;
              }
              if (e.key === "Enter") {
                e.preventDefault();
                e.currentTarget.blur();
              }
            }}
          />
        </label>
        <label>
          Style
          <select
            value={effect || ""}
            onChange={(e) =>
              save(text, (e.target.value as Effect) || undefined)
            }
          >
            <option value="">Plain text</option>
            {styles
              .filter((k) => !family || effects[k] === family)
              .map((k) => (
                <option key={k} disabled={text.length > 100}>
                  {k}
                </option>
              ))}
          </select>
        </label>
      </div>
      <div className="row between wrap gap-2">
        {(family === "list" || family === "deck" || family === "media") && (
          <span className="status-chip" data-tone="muted">
            Separate sections with |
          </span>
        )}
        {family !== "action" && family !== "deck" && (
          <button
            type="button"
            onClick={() => download(product + "-note.txt", text)}
          >
            <Download size={14} aria-hidden="true" />
            Download text
          </button>
        )}
      </div>
    </div>
  );
}
export default function Form({ item, patch, add, source, compose }: Host) {
  const [mode, setMode] = useState("Preview"),
    [error, setError] = useState(""),
    [copied, setCopied] = useState(false),
    [busy, setBusy] = useState(false);
  const d = item.data,
    id = item.id,
    code = String(d.code || ""),
    blocks = code ? readProgram(code) : [],
    values = (d.values || {}) as Values,
    token = String(d.token || "");
  const onlyLookups = blocks.every(
    (b) => b.type === "Lookup" || b.type === "Transcript",
  );
  const calculator = interactive(blocks) && !token;
  const canCollect =
    process.env.NEXT_PUBLIC_OMNI_HOSTED !== "yes" &&
    !calculator &&
    blocks.some((b) => b.type === "Field");
  const url = token ? location.origin + "/respond#" + token : "";
  if (item.kind === "responses")
    return <Responses id={source?.id || ""} add={add} />;
  if (!code)
    return (
      <p role="alert">
        This saved layout is missing. Restore a previous version from Settings.
      </p>
    );
  function changeField(
    index: number,
    props: Partial<Extract<Block, { type: "Field" }>["props"]>,
  ) {
    edit(
      blocks.map((v, i) =>
        i === index && v.type === "Field"
          ? { ...v, props: { ...v.props, ...props } }
          : v,
      ),
    );
  }
  function edit(list: Block[]) {
    const code = encode(list);
    try {
      readProgram(code);
      setError("");
    } catch {
      setError("Check the field length, choices and any formulas using it.");
      return;
    }
    patch({ code, step: 0, values: cleanAnswers(code, values) });
  }
  async function release(action: string) {
    setBusy(true);
    setError("");
    try {
      const result = await api(action, {
        id,
        code,
        capacity: Number(d.capacity || 0),
      });
      patch({
        token: result.token || "",
        expires: result.expires || 0,
        released: action === "release" ? code : "",
      });
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  if (
    blocks.length === 1 &&
    blocks[0].type === "TextBlock" &&
    !token &&
    !d.original
  )
    return <VisualEditor block={blocks[0]} edit={edit} />;
  return (
    <div className={"doc " + ui.editor}>
      {!onlyLookups && (
        <div className={ui.modes}>
          {!d.original && (
            <div role="group" aria-label="Form view" className="editor-tabs">
              {(canCollect
                ? ["Preview", "Fields", "Share"]
                : ["Preview", "Fields"]
              ).map((m) => (
                <button
                  type="button"
                  key={m}
                  className="ghost"
                  aria-pressed={mode === m}
                  onClick={() => {
                    setError("");
                    setMode(m);
                  }}
                >
                  {m === "Fields" ? (
                    <TextCursorInput aria-hidden="true" />
                  ) : m === "Share" ? (
                    <Link2 aria-hidden="true" />
                  ) : (
                    <AirIcon name="eye" />
                  )}
                  {calculator && m === "Preview" ? "Use" : m}
                </button>
              ))}
            </div>
          )}
          {typeof d.original === "string" ? (
            <button
              type="button"
              className="primary"
              onClick={() => {
                try {
                  download(
                    "edited.json",
                    rebuildJson(String(d.original), values),
                  );
                  setError("");
                } catch (e) {
                  setError(message(e));
                }
              }}
            >
              <Download size={14} aria-hidden="true" />
              Download JSON
            </button>
          ) : calculator ? (
            <button
              type="button"
              className="ghost"
              disabled={!Object.keys(values).length}
              onClick={() => patch({ values: {} })}
            >
              Clear inputs
            </button>
          ) : canCollect ? (
            <button
              type="button"
              className="ghost"
              onClick={() => add("responses", {}, id)}
            >
              <ClipboardList aria-hidden="true" />
              Responses
            </button>
          ) : null}
        </div>
      )}
      {onlyLookups ||
      mode === "Preview" ||
      (mode === "Share" && !canCollect) ? (
        <FormView
          title={item.title}
          search={{
            compose,
            saveNote: (body, title) => add("note", { body }, id, title),
            browse: (urls) =>
              add("pages", { urls, reader: true }, id, "Page reader"),
            saveRows: (rows, title) =>
              add(
                "table",
                { board: makeBoard(rows, title, "table") },
                id,
                title,
              ),
          }}
          history={{
            entries: (d.entries as RecordEntry[]) || [],
            save: (entries) => patch({ entries }),
          }}
          saved={Number(d.step || 0)}
          saveStep={(step) => patch({ step })}
          code={code}
          values={values}
          update={(v) => patch({ values: v })}
        />
      ) : mode === "Fields" ? (
        <>
          {blocks.map((b, i) =>
            b.type === "Field" ? (
              <div key={b.id} className="field-row">
                <div className={ui.settings}>
                  <input
                    aria-label={"Label " + (i + 1)}
                    value={b.props.label}
                    onChange={(e) => {
                      if (e.target.value.trim()) {
                        changeField(i, { label: e.target.value });
                      }
                    }}
                  />
                  <select
                    aria-label={"Type " + (i + 1)}
                    value={b.props.kind}
                    onChange={(e) => {
                      const kind = e.target.value as typeof b.props.kind;
                      changeField(i, {
                        control: undefined,
                        kind,
                        options:
                          kind === "choice" ? b.props.options || "Yes|No" : "",
                      });
                    }}
                  >
                    {fieldSchema.shape.kind.options.map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                  {bitsEnabled ? (
                    <WarmTooltip content={"Remove field " + (i + 1)} size="sm">
                      <button
                        type="button"
                        aria-label={"Remove field " + (i + 1)}
                        className="ghost"
                        disabled={
                          blocks.length === 1 ||
                          blocks.some((a) => a.type === "Formula")
                        }
                        onClick={() =>
                          edit(blocks.filter((k) => k.id !== b.id))
                        }
                      >
                        <Trash2 aria-hidden="true" />
                      </button>
                    </WarmTooltip>
                  ) : (
                    <button
                      type="button"
                      aria-label={"Remove field " + (i + 1)}
                      className="ghost"
                      disabled={
                        blocks.length === 1 ||
                        blocks.some((a) => a.type === "Formula")
                      }
                      onClick={() => edit(blocks.filter((k) => k.id !== b.id))}
                    >
                      <Trash2 aria-hidden="true" />
                    </button>
                  )}
                </div>
                {fieldStyles.some((k) => controlTypes[k] === b.props.kind) && (
                  <label>
                    Control
                    <select
                      aria-label={"Control " + (i + 1)}
                      value={b.props.control || ""}
                      onChange={(e) => {
                        const control = e.target
                          .value as keyof typeof controlTypes;
                        changeField(i, { control: control || undefined });
                      }}
                    >
                      <option value="">Standard</option>
                      {fieldStyles
                        .filter((k) => controlTypes[k] === b.props.kind)
                        .map((k) => (
                          <option key={k}>{k}</option>
                        ))}
                    </select>
                  </label>
                )}
                {(b.props.kind === "choice" ||
                  b.props.control === "GhostComplete" ||
                  b.props.control === "MentionDeck") && (
                  <label>
                    Options, separated by |
                    <input
                      defaultValue={b.props.options}
                      onBlur={(e) => {
                        if (
                          b.props.kind !== "choice" ||
                          e.target.value.split("|").filter(Boolean).length >= 2
                        ) {
                          changeField(i, { options: e.target.value });
                        } else setError("Include at least two choices.");
                      }}
                    />
                  </label>
                )}
                {blocks
                  .slice(0, i)
                  .some(
                    (o) =>
                      o.type === "Field" &&
                      ["choice", "checkbox"].includes(o.props.kind),
                  ) && (
                  <label>
                    Display rule
                    <select
                      value={b.props.condition || ""}
                      onChange={(e) => {
                        const condition = e.target.value;
                        const updated = structuredClone(blocks),
                          changed = updated[i];
                        if (changed.type !== "Field") return;
                        if (condition) changed.props.condition = condition;
                        else delete changed.props.condition;
                        edit(updated);
                      }}
                    >
                      <option value="">Always show</option>
                      {b.props.condition?.includes("|") && (
                        <option value={b.props.condition}>
                          {b.props.condition}
                        </option>
                      )}
                      {blocks.slice(0, i).map(
                        (o) =>
                          o.type === "Field" &&
                          ["choice", "checkbox"].includes(o.props.kind) &&
                          (o.props.kind === "choice"
                            ? o.props.options.split("|")
                            : ["Yes"]
                          ).map((value, n) => (
                            <option key={o.id + n} value={o.id + "=" + value}>
                              {o.props.label} = {value}
                            </option>
                          )),
                      )}
                    </select>
                  </label>
                )}
                <label className="row">
                  <input
                    type="checkbox"
                    checked={b.props.required}
                    onChange={(e) => {
                      changeField(i, { required: e.target.checked });
                    }}
                  />
                  Required
                </label>
              </div>
            ) : b.type === "Formula" ? (
              <label key={b.id}>
                {b.props.label}
                <input
                  defaultValue={b.props.expression}
                  maxLength={200}
                  onBlur={(e) => {
                    const expression = e.currentTarget.value.trim();
                    if (expression === b.props.expression) return;
                    const next = blocks.map((v) =>
                      v === b ? { ...b, props: { ...b.props, expression } } : v,
                    );
                    try {
                      readProgram(encode(next));
                      edit(next);
                    } catch {
                      e.currentTarget.value = b.props.expression;
                      setError(
                        "Use a valid expression with earlier numeric IDs.",
                      );
                    }
                  }}
                />
                <small>
                  {blocks
                    .slice(0, i)
                    .filter(
                      (v) =>
                        v.type === "Formula" ||
                        (v.type === "Field" && v.props.kind === "number"),
                    )
                    .map((v) => v.id)
                    .join(", ")}
                </small>
              </label>
            ) : (
              <p key={b.id}>
                {b.type === "TextBlock" ? b.props.text : b.props.label}
              </p>
            ),
          )}
          <button
            type="button"
            className="self-start"
            disabled={blocks.length >= 40}
            onClick={() =>
              edit([...blocks, field("f" + uid().slice(0, 8), "New question")])
            }
          >
            <Plus aria-hidden="true" />
            Add field
          </button>
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className="status-chip" data-tone="muted">
              24 h link · local server · responses stay private
            </span>
            {token && d.released !== code && (
              <span className="status-chip" data-tone="warn">
                Unpublished edits
              </span>
            )}
          </div>
          <label>
            Capacity · 0 for unlimited, excess responses go to a waitlist
            <input
              type="number"
              min={0}
              max={5000}
              value={Number(d.capacity || 0)}
              onChange={(e) => patch({ capacity: Number(e.target.value) })}
            />
          </label>
          <button
            type="button"
            disabled={busy}
            className="primary self-start"
            onClick={() => release("release")}
          >
            {bitsEnabled && busy && (
              <StatusMark status="running" size={14} color="var(--bg)" />
            )}
            {token ? "Replace link" : "Create form link"}
          </button>
          {token && (
            <div className="flex flex-col gap-3 rounded-xl border border-[var(--line)] bg-[var(--base)] p-3">
              <div className="row between wrap gap-2">
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium"
                >
                  Open guest form
                  <ExternalLink size={13} aria-hidden="true" />
                </a>
                <button
                  type="button"
                  className="ghost"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(url);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1800);
                    } catch {
                      setError("Copy unavailable. Select the link below.");
                    }
                  }}
                >
                  {copied ? (
                    <Check size={14} aria-hidden="true" />
                  ) : (
                    <Copy size={14} aria-hidden="true" />
                  )}
                  {copied ? "Copied" : "Copy link"}
                </button>
              </div>
              <input aria-label="Form link" readOnly value={url} />
              <label>
                Embed
                <textarea
                  readOnly
                  value={
                    '<iframe title="Response form" src="' +
                    url +
                    '" width="100%" height="620"></iframe>'
                  }
                />
              </label>
              <button
                type="button"
                className="danger self-start"
                disabled={busy}
                onClick={() => release("revoke")}
              >
                Revoke link
              </button>
            </div>
          )}
        </>
      )}
      {error && (
        <div
          role="alert"
          aria-live="polite"
          className="flex items-center gap-2 rounded-lg border border-[var(--bad)]/40 bg-[var(--base)] px-3 py-2 text-[13px] font-medium"
          style={{ color: "var(--bad)" }}
        >
          <AlertCircle size={15} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
