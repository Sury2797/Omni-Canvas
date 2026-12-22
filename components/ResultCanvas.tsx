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
import css from "./ResultCanvas.module.css";

type Row = BoardData["rows"][number];
type Props = {
  board: BoardData;
  layout: Layout;
  update: (data: Partial<BoardData>) => void;
  switchView: (layout: Layout) => void;
  play: (url: string) => void;
};
type Session = Props & {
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
function Entry({ row }: { row: Row }) {
  const { board, fields: f, selected, update, play, layout } = useResults();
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
      {url && video && (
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
            <Entry key={row.id} row={row} />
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
  props: z.object({}),
  component: function Bars() {
    const { rows, fields, board, update } = useResults();
    const [field, setField] = useState(
      fields.metrics[0] || fields.source || fields.title,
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
const ResultView = defineComponent({
  name: "ResultView",
  description: "Interactive result canvas",
  props: z.object({
    children: z.array(z.union([ResultList.ref, ResultBars.ref])),
  }),
  component: ({ props, renderNode }) => <>{renderNode(props.children)}</>,
});
const library = createLibrary({
  root: "ResultView",
  components: [ResultView, ResultList, ResultBars],
});
export default function ResultCanvas(props: Props) {
  const { board, layout, update, switchView } = props;
  const fields = profile(board),
    selected = new Set(board.selected);
  const rows = visibleRows(board);
  const mode =
    layouts.includes(layout) && layout !== "Table" ? layout : "Gallery";
  const code =
    "root = ResultView([content])\ncontent = " +
    (mode === "Chart" ? "ResultBars()" : 'ResultList("' + mode + '")');
  return (
    <Context.Provider value={{ ...props, fields, selected, rows }}>
      <div className={css.canvas}>
        <nav aria-label="Result layout">
          {layouts.map((name) => (
            <button
              key={name}
              aria-pressed={name === layout}
              onClick={() => switchView(name)}
            >
              {name}
            </button>
          ))}
        </nav>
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
        {rows.length ? (
          <Renderer
            response={code}
            library={library}
            isStreaming={false}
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
