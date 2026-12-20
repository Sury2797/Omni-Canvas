"use client";
import { Check } from "lucide-react";
import { useMemo, useState } from "react";
import { chapters } from "../lib/lesson";
import { timeLabel } from "../lib/roomClient";
import type { Cue } from "../lib/roomMedia";
import StatusMark from "./bits/StatusMark";
import css from "./Room.module.css";

const BITS = process.env.NEXT_PUBLIC_OMNI_BITS !== "off";

type Progress = { active: number; done: number[] };

function restore(key: string, count: number): Progress {
  try {
    const data = JSON.parse(localStorage.getItem(key) || "null");
    const valid = (n: number) => Number.isInteger(n) && n >= 0 && n < count;
    if (valid(data?.active) && Array.isArray(data.done))
      return {
        active: data.active,
        done: [...new Set<number>(data.done.filter(valid))],
      };
  } catch {}
  return { active: 0, done: [] };
}

export function Lesson({
  cues,
  duration,
  storage,
  seek,
  topic,
}: {
  cues: Cue[];
  duration: number;
  storage: string;
  seek: (n: number) => void;
  topic: string;
}) {
  const all = useMemo(() => chapters(cues, duration), [cues, duration]);
  const highlights = useMemo(
    () => (topic.trim() ? chapters(cues, duration, topic) : all),
    [cues, duration, topic, all],
  );
  const [progress, set] = useState(() => restore(storage, cues.length));
  const [warning, warn] = useState(false);
  const [revealed, reveal] = useState(false);
  const lesson = all.find((c) => c.first === progress.active) ?? all[0];

  function save(next: Progress) {
    set(next);
    try {
      localStorage.setItem(storage, JSON.stringify(next));
      warn(false);
    } catch {
      warn(true);
    }
  }

  if (!lesson)
    return (
      <div className={css.emptyState} style={{ marginTop: 8 }}>
        <p style={{ margin: 0 }}>
          {duration > 0
            ? "No captions fall inside this recording."
            : "Load the recording to check chapter times."}
        </p>
      </div>
    );

  const index = all.indexOf(lesson);
  const done = progress.done.includes(lesson.first);
  const pct = all.length
    ? Math.round((progress.done.length / all.length) * 100)
    : 0;

  function select(i: number) {
    const next = all[i];
    if (!next) return;
    save({ ...progress, active: next.first });
    reveal(false);
    seek(next.start);
  }

  return (
    <section className={css.section} aria-label="Spoken timeline">
      <div className={css.line} style={{ justifyContent: "space-between" }}>
        <strong>Spoken timeline</strong>
        <span
          className={css.statusChip}
          data-tone={progress.done.length === all.length ? "ok" : undefined}
          style={{ fontVariantNumeric: "tabular-nums" }}
        >
          {progress.done.length} / {all.length} reviewed
        </span>
      </div>

      <div
        role="progressbar"
        aria-label="Chapters reviewed"
        aria-valuemin={0}
        aria-valuemax={all.length}
        aria-valuenow={progress.done.length}
        style={{
          height: 5,
          borderRadius: 999,
          background: "var(--soft)",
          overflow: "hidden",
          margin: "6px 0 8px",
          border: "1px solid var(--line)",
        }}
      >
        <div
          style={{
            height: "100%",
            width: `${pct}%`,
            borderRadius: 999,
            background: "var(--accent)",
            transition: "width 240ms cubic-bezier(0.16, 1, 0.3, 1)",
          }}
        />
      </div>

      <small>
        Suggested from caption timing and pauses. Search above to narrow
        highlights.
      </small>

      {topic.trim() ? (
        <small style={{ color: "var(--accent)" }}>
          Matching excerpts · {highlights.length}
        </small>
      ) : null}

      <div
        style={{
          display: "grid",
          gap: 4,
          margin: "8px 0 12px",
        }}
      >
        {highlights.map((c) => {
          const isActive =
            c.first === lesson.first ||
            all.findLastIndex((a) => a.first <= c.first) === index;
          const isDone = progress.done.includes(
            all[all.findLastIndex((a) => a.first <= c.first)]?.first ?? -1,
          );
          return (
            <button
              key={c.first}
              type="button"
              className={css.cue}
              aria-current={isActive ? "true" : undefined}
              style={{
                border: isActive
                  ? "1px solid color-mix(in srgb, var(--accent) 45%, var(--line))"
                  : "1px solid var(--line)",
                background: isActive
                  ? "color-mix(in srgb, var(--accent) 10%, var(--soft))"
                  : "transparent",
                alignItems: "center",
              }}
              onClick={() => {
                const i = all.findLastIndex((a) => a.first <= c.first);
                save({ ...progress, active: all[i].first });
                reveal(false);
                seek(c.start);
              }}
            >
              <time style={{ flexShrink: 0 }}>
                {timeLabel(c.start)}–{timeLabel(c.end)}
              </time>
              <span style={{ flex: 1, minWidth: 0 }}>
                {c.text.length > 85 ? c.text.slice(0, 85) + "…" : c.text}
              </span>
              {isDone && (
                <Check
                  size={13}
                  aria-hidden
                  style={{ color: "var(--accent)", flexShrink: 0 }}
                />
              )}
            </button>
          );
        })}
      </div>

      <div
        style={{
          border: "1px solid var(--line)",
          borderRadius: 12,
          padding: 12,
          background: "color-mix(in srgb, var(--soft) 55%, var(--surface))",
          display: "grid",
          gap: 8,
        }}
      >
        <div className={css.line} style={{ margin: 0, gap: 8 }}>
          {BITS ? (
            <StatusMark
              status={done ? "done" : "pending"}
              size={15}
              color="var(--muted)"
              doneColor="var(--accent)"
              strike={false}
            />
          ) : null}
          <strong>
            Practice · Chapter {index + 1} of {all.length}
          </strong>
        </div>

        <small aria-live="polite" style={{ margin: 0 }}>
          {progress.done.length} reviewed ·{" "}
          {warning
            ? "Progress is temporary. Browser storage unavailable."
            : "Progress stays in this browser."}
        </small>

        {warning && (
          <div role="alert" style={{ fontSize: 12 }}>
            Browser storage is blocked, so review marks reset on reload.
          </div>
        )}

        <p style={{ margin: 0 }}>
          Listen from {timeLabel(lesson.start)} to {timeLabel(lesson.end)}.
          Summarize the point in your own words, then check the transcript.
        </p>

        <div className={css.line} style={{ margin: "2px 0 0" }}>
          <button type="button" onClick={() => select(index)}>
            Jump to start
          </button>
          <button
            type="button"
            aria-pressed={revealed}
            onClick={() => reveal(!revealed)}
          >
            {revealed ? "Hide excerpt" : "Check against captions"}
          </button>
          <button
            type="button"
            className={done ? "" : "primary"}
            aria-pressed={done}
            onClick={() =>
              save({
                ...progress,
                done: done
                  ? progress.done.filter((n) => n !== lesson.first)
                  : [...progress.done, lesson.first],
              })
            }
          >
            {done ? "Mark for review" : "Mark reviewed"}
          </button>
          <button
            type="button"
            disabled={!index}
            onClick={() => select(index - 1)}
          >
            Previous chapter
          </button>
          <button
            type="button"
            disabled={index === all.length - 1}
            onClick={() => select(index + 1)}
          >
            Next chapter
          </button>
        </div>

        {revealed && (
          <blockquote
            style={{
              margin: "4px 0 0",
              padding: "10px 12px",
              borderLeft: "3px solid var(--accent)",
              borderRadius: "0 8px 8px 0",
              background: "var(--surface)",
              color: "var(--ink)",
            }}
          >
            {lesson.text}
          </blockquote>
        )}
      </div>
    </section>
  );
}
