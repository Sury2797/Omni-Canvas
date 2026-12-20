"use client";
import { useState, useRef, useEffect } from "react";
import { Info, Play, Square } from "lucide-react";
import { type BoardData, visibleRows } from "../lib/board";
import SquishSwitch from "./bits/SquishSwitch";
import StatusMark from "./bits/StatusMark";
import WarmTooltip from "./bits/WarmTooltip";

const bitsEnabled = process.env.NEXT_PUBLIC_OMNI_BITS !== "off";
type Panel = { data: BoardData; update: (d: BoardData) => void };
const stages = ["Saved", "Applied", "Interview", "Offer", "Closed"];
export function Kanban({ data, update }: Panel) {
  const [dragOver, setDragOver] = useState<string | null>(null);
  const rows = visibleRows(data);
  function move(id: string, where: string) {
    if (stages.includes(where) && rows.some((r) => r.id === id))
      update({ ...data, stages: { ...data.stages, [id]: where } });
  }
  const notice = (
    <span className="status-chip inline-flex items-center gap-1" data-tone="muted">
      <Info size={12} aria-hidden="true" />
      Personal tracking only
    </span>
  );
  return (
    <div className="doc">
      <div className="row between wrap gap-2">
        {bitsEnabled ? (
          <WarmTooltip
            content="Moving a card does not submit an application or confirm employer receipt."
            size="sm"
          >
            {notice}
          </WarmTooltip>
        ) : (
          <small>
            Personal tracking only. Moving a card does not submit an application
            or confirm employer receipt.
          </small>
        )}
        <span className="badge-count tabular-nums">
          {rows.length} {rows.length === 1 ? "card" : "cards"}
        </span>
      </div>
      <div className="lanes">
        {stages.map((stage) => {
          const list = rows.filter(
            (row) => (data.stages?.[row.id] || stages[0]) === stage,
          );
          const activeDrop = dragOver === stage;
          return (
            <section
              key={stage}
              aria-label={stage + " stage"}
              className={`border transition-colors ${activeDrop ? "border-[var(--accent)]" : "border-[var(--line)]"}`}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOver !== stage) setDragOver(stage);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null))
                  setDragOver((prev) => (prev === stage ? null : prev));
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(null);
                move(e.dataTransfer.getData("application/omni-record"), stage);
              }}
            >
              <h3 className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-2 text-[13px] font-semibold">
                <span>{stage}</span>
                <span className="badge-count tabular-nums">{list.length}</span>
              </h3>
              {list.length === 0 && rows.length > 0 && (
                <p className="mt-3 rounded-lg border border-dashed border-[var(--line)] px-2 py-4 text-center text-[12px]">
                  Drop cards here
                </p>
              )}
              {list.map((r) => {
                const title =
                  r.values.Title || r.values[data.columns[0]] || "Untitled";
                return (
                  <div
                    key={r.id}
                    draggable
                    className="transition-colors hover:border-[var(--accent)]/60"
                    onDragStart={(e) =>
                      e.dataTransfer.setData("application/omni-record", r.id)
                    }
                    onDragEnd={() => setDragOver(null)}
                  >
                    <strong className="block text-[13px]">{title}</strong>
                    {(r.values.Company || r.values[data.columns[1]]) && (
                      <p className="mt-0.5 text-[12px]">
                        {r.values.Company || r.values[data.columns[1]]}
                      </p>
                    )}
                    <select
                      aria-label={"Stage for " + title}
                      value={stage}
                      onChange={(e) => move(r.id, e.target.value)}
                    >
                      {stages.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </section>
          );
        })}
      </div>
      {!rows.length && (
        <div className="empty-card p-4">
          <p className="font-medium text-[var(--ink)]">No cards to show</p>
          <small>Open Rows to add a record or clear the current filters.</small>
        </div>
      )}
    </div>
  );
}
const scales = {
  Major: [0, 2, 4, 5, 7, 9, 11, 12],
  Minor: [0, 2, 3, 5, 7, 8, 10, 12],
  Pentatonic: [0, 3, 5, 7, 10, 12],
};
function numeric(raw: string) {
  const value = raw?.trim();
  return /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(value) &&
    Number.isFinite(Number(value))
    ? Number(value)
    : null;
}
export function Audition({ data, update }: Panel) {
  const ref = useRef<AudioContext | null>(null),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    [playing, setPlaying] = useState(false),
    [message, tell] = useState("");
  const rows = visibleRows(data).slice(0, 32);
  const state = data.sound ?? {
    field:
      data.columns.find((c) =>
        rows.some((r) => numeric(r.values[c]) !== null),
      ) || data.columns[0],
    scale: "Pentatonic" as const,
    tempo: 120,
    reverse: false,
  };
  const values = rows.map((r) => numeric(r.values[state.field])),
    numbers = values.filter((v) => v !== null);
  const min = Math.min(...numbers),
    max = Math.max(...numbers);
  const steps = scales[state.scale];
  const notes = values.map((v) =>
    v === null ? null : max === min ? 0.5 : (v - min) / (max - min),
  );
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      void ref.current?.close();
    },
    [],
  );
  function stop() {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (ref.current) {
      void ref.current.close();
      ref.current = null;
    }
    setPlaying(false);
    tell("Stopped");
  }
  function edit(change: Partial<typeof state>) {
    stop();
    update({ ...data, sound: { ...state, ...change } });
  }
  async function start() {
    stop();
    try {
      const ctx = (ref.current = new AudioContext());
      await ctx.resume();
      if (ref.current !== ctx) return;
      const span = 30 / state.tempo;
      notes.forEach((ratio, i) => {
        if (ratio === null) return;
        const n = Math.round(
          (state.reverse ? 1 - ratio : ratio) * (steps.length - 1),
        );
        const tone = ctx.createOscillator(),
          volume = ctx.createGain(),
          when = ctx.currentTime + 0.04 + span * i;
        tone.frequency.value = 220 * 2 ** (steps[n] / 12);
        volume.gain.setValueAtTime(0, when);
        volume.gain.linearRampToValueAtTime(0.11, when + 0.01);
        volume.gain.exponentialRampToValueAtTime(0.0001, when + span * 0.95);
        tone.connect(volume).connect(ctx.destination);
        tone.start(when);
        tone.stop(when + span);
      });
      setPlaying(true);
      tell("Playing " + numbers.length + " notes");
      timer.current = setTimeout(
        () => {
          if (ref.current === ctx) {
            stop();
            tell("Finished");
          }
        },
        100 + span * notes.length * 1000,
      );
    } catch {
      setPlaying(false);
      tell("Audio unavailable. Check playback permissions.");
    }
  }
  return (
    <div className="doc">
      <div className="shelf">
        <label>
          Numeric field
          <select
            value={state.field}
            onChange={(e) => edit({ field: e.target.value })}
          >
            {data.columns.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Scale
          <select
            value={state.scale}
            onChange={(e) =>
              edit({ scale: e.target.value as typeof state.scale })
            }
          >
            {Object.keys(scales).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="tabular-nums">Tempo · {state.tempo} BPM</span>
          <input
            type="range"
            min={60}
            max={200}
            value={state.tempo}
            onChange={(e) => edit({ tempo: Number(e.target.value) })}
          />
        </label>
      </div>
      {bitsEnabled ? (
        <SquishSwitch
          checked={state.reverse}
          label="Higher values play lower pitches"
          onChange={(reverse) => edit({ reverse })}
          trackColor="var(--soft)"
          trackOnColor="var(--accent)"
          thumbColor="var(--muted)"
          thumbOnColor="var(--bg)"
          width={44}
          height={24}
          radius={12}
          className="text-[13px] text-[var(--muted)]"
        />
      ) : (
        <label className="row">
          <input
            type="checkbox"
            checked={state.reverse}
            onChange={(e) => edit({ reverse: e.target.checked })}
          />
          Higher values play lower pitches
        </label>
      )}
      <div
        role="img"
        aria-label={
          numbers.length +
          " pitched bars and " +
          (values.length - numbers.length) +
          " rests"
        }
        className="score rounded-xl border border-[var(--line)] bg-[var(--base)] p-3"
      >
        {notes.map((v, i) => (
          <i
            key={i}
            title={
              v === null
                ? "Row " + (i + 1) + ": Rest"
                : "Row " + (i + 1) + ": " + String(values[i])
            }
            className="min-w-[4px] rounded-full transition-[height,opacity] duration-150"
            style={{
              height: v === null ? 3 : 14 + 84 * (state.reverse ? 1 - v : v),
              background: v === null ? "var(--line)" : "var(--accent)",
              opacity: v === null ? 0.75 : playing ? 1 : 0.85,
            }}
          />
        ))}
      </div>
      <div className="row between wrap gap-2">
        <div className="row wrap gap-2">
          <button
            type="button"
            className="primary"
            disabled={!numbers.length}
            onClick={start}
          >
            <Play size={14} aria-hidden="true" />
            Audition
          </button>
          <button type="button" onClick={stop}>
            <Square size={13} aria-hidden="true" />
            Stop sound
          </button>
          <span
            role="status"
            aria-live="polite"
            className="inline-flex items-center gap-1.5 text-[13px] text-[var(--muted)]"
          >
            {bitsEnabled && playing && (
              <StatusMark
                status="running"
                size={14}
                color="var(--accent)"
              />
            )}
            {message}
          </span>
        </div>
        <small className="tabular-nums">
          First {values.length} visible rows · {values.length - numbers.length}{" "}
          rests · 220 to 440 Hz
        </small>
      </div>
    </div>
  );
}
