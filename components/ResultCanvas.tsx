"use client";
import { createContext, useContext, useState } from "react";
import { createLibrary, defineComponent } from "@openuidev/react-lang";
import { z } from "zod";
import { ArrowUpRight, Bookmark, BookmarkCheck, Play } from "lucide-react";
import { Renderer } from "./Air";
import { safeURL, visibleRows, type BoardData } from "../lib/board";
import { youtubeId } from "../lib/roomMedia";
import {
  layouts,
  numberValue,
  profile,
  type Layout,
} from "../lib/result-layout";
import {
  compose,
  program,
  applyControls,
  parts,
  type Settings,
  type Design,
} from "../lib/composition";
import { summarize } from "../lib/lens";
import css from "./ResultCanvas.module.css";

type Row = BoardData["rows"][number];
type Props = {
  proposal: unknown;
  custom: boolean;
  save: (design: Design) => void;
  board: BoardData;
  layout: Layout;
  update: (data: Partial<BoardData>) => void;
  switchView: (layout: Layout) => void;
  play?: (url: string) => void;
  streaming?: boolean;
};
type Session = Props & {
  blocks: Design;
  settings: Settings;
  set: (i: number, val: string) => void;
  fields: ReturnType<typeof profile>;
  rows: Row[];
  selected: Set<string>;
};
const Context = createContext<Session | null>(null);
function useResults() {
  return useContext(Context)!;
}
function displayDate(raw: string) {
  if (!/^\d{4}-\d\d-\d\dT/.test(raw) || Number.isNaN(Date.parse(raw)))
    return raw;
  return new Date(raw).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
function Entry({ row, layout }: { row: Row; layout: Layout }) {
  const { board, fields: f, selected, update, play } = useResults();
  const v = row.values;
  const url = f.link && safeURL(v[f.link]);
  const video = url && youtubeId(url);
  const marked = selected.has(row.id);
  const toggle = () =>
    update({
      selected: marked
        ? board.selected.filter((id) => id !== row.id)
        : [...board.selected, row.id],
    });
  const title = v[f.title] || (url && new URL(url).hostname) || "Untitled";
  const extra = board.columns.filter(
    (k) => v[k] && ![f.source, f.link, f.title, f.summary, f.date].includes(k),
  );
  return (
    <section className={css.entry}>
      {layout === "Gallery" && url && video && (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          aria-label={"Watch " + title}
          className={css.preview}
        >
          {/* Public video IDs only. No arbitrary thumbnail URLs from tools. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            loading="lazy"
            alt=""
            referrerPolicy="no-referrer"
            src={"https://i.ytimg.com/vi/" + video + "/mqdefault.jpg"}
            onError={(e) => {
              e.currentTarget.parentElement!.hidden = true;
            }}
          />
        </a>
      )}
      <header>
        <small>
          {[f.source && v[f.source], f.date && displayDate(v[f.date] || "")]
            .filter(Boolean)
            .join(" · ")}
        </small>
        <button
          aria-label={(marked ? "Remove bookmark for " : "Bookmark ") + title}
          aria-pressed={marked}
          onClick={toggle}
        >
          {marked ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}
        </button>
      </header>
      <strong>
        {url ? (
          <a target="_blank" rel="noreferrer" href={url}>
            {title} <ArrowUpRight size={14} />
          </a>
        ) : (
          title
        )}
      </strong>
      {url && video && play && (
        <button className={css.play} onClick={() => play(url)}>
          <Play size={13} />
          Open in room
        </button>
      )}
      {f.summary && v[f.summary] && (
        <p>
          {v[f.summary]
            .replace(/\[([^\]]+)\]\(https?:\/\/[^)]*\)/g, "$1")
            .replace(/https?:\/\/\S+/g, "")
            .trim()}
        </p>
      )}
      {layout === "Compare" ? (
        <dl>
          {board.columns
            .filter(
              (k) =>
                ![f.link, f.title, f.summary, f.source, f.date].includes(k),
            )
            .map((k) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v[k] || "—"}</dd>
              </div>
            ))}
        </dl>
      ) : (
        <>
          {f.metrics.length > 0 && (
            <small>
              {f.metrics
                .filter((k) => v[k])
                .slice(0, 3)
                .map(
                  (k) =>
                    k + " " + (numberValue(v[k])?.toLocaleString() ?? v[k]),
                )
                .join(" · ")}
            </small>
          )}
          {(extra.length > 0 || (f.summary && v[f.summary])) && (
            <details>
              <summary>Details</summary>
              <dl>
                {[...(f.summary ? [f.summary] : []), ...extra].map((k) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v[k]}</dd>
                  </div>
                ))}
              </dl>
            </details>
          )}
        </>
      )}
    </section>
  );
}
const ResultList = defineComponent({
  name: "ResultList",
  description: "Read, compare or bookmark verified records",
  props: z.object({
    mode: z.enum(["Gallery", "Reader", "Timeline", "Compare"]),
  }),
  component: function List({ props }) {
    const { rows, fields, selected } = useResults();
    const [expanded, expand] = useState(false);
    const time = (row: Row) =>
      fields.date ? Date.parse(row.values[fields.date]) : NaN;
    const sorted =
      props.mode === "Timeline"
        ? [...rows].sort(
            (a, b) =>
              (Number.isNaN(time(b)) ? -Infinity : time(b)) -
              (Number.isNaN(time(a)) ? -Infinity : time(a)),
          )
        : rows;
    const pool =
      props.mode === "Compare" && selected.size >= 2
        ? sorted.filter((r) => selected.has(r.id))
        : sorted;
    const limit = props.mode === "Compare" ? 4 : 12;
    return (
      <>
        {props.mode === "Timeline" && !fields.date && (
          <p>No date column was returned. Showing source order.</p>
        )}
        {props.mode === "Compare" && (
          <p>
            {selected.size >= 2
              ? "Comparing bookmarks"
              : "Bookmark two or more results to compare just those."}
          </p>
        )}
        <div className={css[props.mode]}>
          {pool.slice(0, expanded ? undefined : limit).map((row) => (
            <Entry key={row.id} row={row} layout={props.mode} />
          ))}
        </div>
        {pool.length > limit && (
          <button onClick={() => expand(!expanded)}>
            {expanded ? "Show fewer" : "Show all " + pool.length}
          </button>
        )}
      </>
    );
  },
});
const ResultBars = defineComponent({
  name: "ResultBars",
  description: "Rank measured values or group records by frequency",
  props: z.object({ index: z.number().int() }),
  component: function Bars({ props }) {
    const { rows, fields, board, update, blocks } = useResults();
    const [field, setField] = useState(
      blocks[props.index]?.field ||
        fields.metrics[0] ||
        fields.source ||
        fields.title,
    );
    const key = board.columns.includes(field) ? field : fields.title;
    const numeric = fields.metrics.includes(key);
    const bars = new Map<
      string,
      { label: string; value: number; ids: string[] }
    >();
    for (const row of rows) {
      const raw = row.values[key];
      if (!raw) continue;
      if (numeric) {
        const n = numberValue(raw);
        if (n !== undefined)
          bars.set(row.id, {
            label: row.values[fields.title] || raw,
            value: n,
            ids: [row.id],
          });
      } else {
        const bar = bars.get(raw) ?? { label: raw, value: 0, ids: [] };
        bar.value++;
        bar.ids.push(row.id);
        bars.set(raw, bar);
      }
    }
    const ranked = [...bars.values()].sort((a, b) => b.value - a.value);
    const max = Math.max(1, ...ranked.map((b) => Math.abs(b.value)));
    return (
      <div className={css.bars}>
        <label>
          {numeric ? "Rank by " : "Count by "}
          <select value={key} onChange={(e) => setField(e.target.value)}>
            {board.columns.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <small>Select a bar to bookmark its records.</small>
        {ranked.map(({ label, value, ids }) => {
          const active = ids.every((id) => board.selected.includes(id));
          return (
            <button
              key={ids[0]}
              aria-pressed={active}
              onClick={() =>
                update({
                  selected: active
                    ? board.selected.filter((id) => !ids.includes(id))
                    : [...new Set([...board.selected, ...ids])],
                })
              }
            >
              <span>{label}</span>
              <b>{value.toLocaleString()}</b>
              <i
                style={{
                  width: (100 * Math.abs(value)) / max + "%",
                  background: value < 0 ? "var(--muted)" : undefined,
                }}
              />
            </button>
          );
        })}
        {!ranked.length && <p>No values for this field.</p>}
      </div>
    );
  },
});
const DataControl = defineComponent({
  name: "DataControl",
  description: "A bound filter, numeric control, sort or calculated value",
  props: z.object({ index: z.number().int().nonnegative() }),
  component: function Control({ props: { index } }) {
    const { board, blocks, settings, set, rows } = useResults();
    const block = blocks[index];
    if (!block) return null;
    const { kind, field = "" } = block;
    const value = settings[index] ?? "";
    const options = board.rows.map((r) => r.values[field]).filter(Boolean);
    const numbers = options.map(numberValue).filter((n) => n !== undefined);
    if (kind === "Count")
      return (
        <div className={css.metric}>
          <strong>{rows.length}</strong> of {board.rows.length} results
        </div>
      );
    if (kind === "Filter" || kind === "Sort")
      return (
        <label className={css.control}>
          {kind === "Sort" ? "Sort by " : "Filter by "}
          {field}
          <select value={value} onChange={(e) => set(index, e.target.value)}>
            {kind === "Sort" ? (
              <>
                <option value="">Source order</option>
                <option value="asc">Ascending</option>
                <option value="desc">Descending</option>
              </>
            ) : (
              <>
                <option value="">All values</option>
                {[...new Set(options)].sort().map((o) => (
                  <option key={o} value={o}>
                    {o.slice(0, 70)}
                  </option>
                ))}
              </>
            )}
          </select>
        </label>
      );
    if (kind === "Range" && numbers.length) {
      const min = Math.min(...numbers),
        max = Math.max(...numbers);
      return (
        <label className={css.control}>
          Minimum {field} · {value ? Number(value).toLocaleString() : "Any"}
          <input
            aria-label={"Minimum " + field}
            type="range"
            min={min}
            max={max}
            step="any"
            value={value || min}
            onChange={(e) => set(index, e.target.value)}
          />
        </label>
      );
    }
    const current = rows
      .map((r) => numberValue(r.values[field]))
      .filter((n) => n !== undefined);
    const total = current.reduce((sum, x) => sum + x, 0);
    return (
      <div className={css.metric}>
        {kind} {field}{" "}
        <strong>
          {current.length
            ? (kind === "Average"
                ? total / current.length
                : total
              ).toLocaleString(undefined, { maximumFractionDigits: 2 })
            : "—"}
        </strong>
      </div>
    );
  },
});
const DataLens = defineComponent({
  name: "DataLens",
  description: "Generated grouping with selectable measures",
  props: z.object({ index: z.number().int().nonnegative() }),
  component: function LensView({ props: { index } }) {
    const { board, blocks, settings, set } = useResults();
    const spec = blocks[index]?.spec;
    if (!spec) return null;
    const groups = summarize(
      applyControls(visibleRows(board), blocks, { ...settings, [index]: "" }),
      spec,
    );
    const peaks = spec.measures.map((_, i) =>
      Math.max(0, ...groups.map((g) => Math.abs(g.values[i] ?? 0))),
    );
    return (
      <section className={css.lens} aria-label={spec.title}>
        <strong>
          {spec.group === "site_name" ? "By website" : spec.title}
        </strong>
        <small>
          Choose a {spec.group === "site_name" ? "website" : spec.group} to
          filter. Select it again to clear.
        </small>
        <div>
          {groups.map(({ name, values }) => (
            <button
              key={name}
              type="button"
              aria-pressed={settings[index] === name}
              onClick={() => set(index, settings[index] === name ? "" : name)}
            >
              <b>{name}</b>
              {spec.measures.map(({ op, field, by, display }, i) => {
                const v = values[i];
                const label =
                  op === "ratio"
                    ? field + " / " + by
                    : op === "share"
                      ? "Share"
                      : op === "count"
                        ? "Records"
                        : op + " " + field;
                return (
                  <span key={i}>
                    <span>{label}</span>{" "}
                    <strong>
                      {v === undefined || !Number.isFinite(v)
                        ? "—"
                        : v.toLocaleString(undefined, {
                            maximumFractionDigits: 2,
                          }) + (op === "ratio" || op === "share" ? "%" : "")}
                    </strong>
                    {display === "bar" && v !== undefined && peaks[i] > 0 && (
                      <i
                        style={{ width: (100 * Math.abs(v)) / peaks[i] + "%" }}
                      />
                    )}
                  </span>
                );
              })}
            </button>
          ))}
        </div>
        {!groups.length && <small>No groups match the current filters.</small>}
      </section>
    );
  },
});
const ResultView = defineComponent({
  name: "ResultView",
  description: "Interactive result canvas",
  props: z.object({
    children: z.array(
      z.union([ResultList.ref, ResultBars.ref, DataControl.ref, DataLens.ref]),
    ),
  }),
  component: ({ props, renderNode }) => <>{renderNode(props.children)}</>,
});
const library = createLibrary({
  root: "ResultView",
  components: [ResultView, ResultList, ResultBars, DataControl, DataLens],
});
export default function ResultCanvas(props: Props) {
  const { board, layout, update, switchView } = props;
  const fields = profile(board),
    selected = new Set(board.selected);
  const settings: Settings = props.custom ? (board.resultSettings ?? {}) : {};
  const setSettings = (resultSettings: Settings) => update({ resultSettings });
  const designed = compose(board, layout, props.proposal);
  const blocks: Design = props.custom
    ? designed
    : [{ kind: layout === "Table" ? "Reader" : layout }];
  const rows = applyControls(visibleRows(board), blocks, settings);
  const code = program(blocks);
  function save(next: Design) {
    props.save(compose(board, layout, next));
  }
  return (
    <Context.Provider
      value={{
        ...props,
        fields,
        selected,
        rows,
        blocks,
        settings,
        set: (i, val) => setSettings({ ...settings, [i]: val }),
      }}
    >
      <div className={css.canvas}>
        {board.lookupNote && <small>{board.lookupNote}</small>}
        {!props.streaming && (
          <>
            <nav aria-label="Result layout">
              <button
                aria-pressed={props.custom}
                onClick={() => save(designed)}
              >
                Canvas
              </button>
              {layouts.map((name) => (
                <button
                  key={name}
                  aria-pressed={!props.custom && name === layout}
                  onClick={() => switchView(name)}
                >
                  {name}
                </button>
              ))}
            </nav>
            <details className={css.editor}>
              <summary>Customize canvas</summary>
              {designed.map((block, i) => (
                <div key={i}>
                  <span>{block.kind}</span>
                  {block.spec?.title}
                  {block.field && !block.spec && (
                    <select
                      aria-label={"Field for " + block.kind}
                      value={block.field}
                      onChange={(e) =>
                        save(
                          designed.map((b, j) =>
                            i === j ? { ...b, field: e.target.value } : b,
                          ),
                        )
                      }
                    >
                      {(["Range", "Average", "Total"].includes(block.kind)
                        ? fields.metrics
                        : board.columns
                      ).map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  )}
                  <button
                    aria-label={"Move " + block.kind + " up"}
                    disabled={!i}
                    onClick={() => {
                      const next = designed.slice();
                      next.splice(i, 1);
                      next.splice(i - 1, 0, block);
                      save(next);
                    }}
                  >
                    ↑
                  </button>
                  <button
                    aria-label={"Remove " + block.kind}
                    disabled={designed.length === 1}
                    onClick={() => save(designed.filter((_, j) => i !== j))}
                  >
                    ×
                  </button>
                </div>
              ))}
              <select
                aria-label="Add component"
                value=""
                disabled={designed.length >= 12}
                onChange={(e) =>
                  save([
                    { kind: e.target.value as Design[number]["kind"] },
                    ...designed,
                  ])
                }
              >
                <option value="" disabled>
                  Add component…
                </option>
                {parts
                  .filter((k) => k !== "Lens")
                  .filter(
                    (k) =>
                      fields.metrics.length ||
                      !["Range", "Total", "Average"].includes(k),
                  )
                  .map((k) => (
                    <option key={k}>{k}</option>
                  ))}
              </select>
            </details>
          </>
        )}
        <div className={css.tools}>
          <input
            type="search"
            aria-label="Filter results"
            placeholder={"Search " + board.rows.length + " results"}
            value={board.search}
            onChange={(e) => update({ search: e.target.value })}
          />
          <button
            aria-pressed={!!board.filters.selected}
            onClick={() =>
              update({
                filters: {
                  ...board.filters,
                  selected: !board.filters.selected,
                },
              })
            }
          >
            Saved · {selected.size}
          </button>
        </div>
        {Object.values(settings).some(Boolean) && (
          <button onClick={() => setSettings({})}>Reset controls</button>
        )}
        {rows.length === 0 && (
          <button
            onClick={() => {
              update({ filters: {}, search: "", resultSettings: {} });
            }}
          >
            Clear filters
          </button>
        )}
        {board.rows.length ? (
          <Renderer
            key={JSON.stringify(blocks)}
            response={code}
            library={library}
            isStreaming={!!props.streaming}
            publishObservability={false}
          />
        ) : (
          <div>
            No matching results.{" "}
            <button onClick={() => update({ filters: {}, search: "" })}>
              Clear filters
            </button>
          </div>
        )}
      </div>
    </Context.Provider>
  );
}
