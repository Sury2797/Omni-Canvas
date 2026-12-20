"use client";
import { Pause, Play, RefreshCw, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { timeLabel } from "../lib/roomClient";
import { localMedia } from "../lib/roomMedia";
import StatusMark from "./bits/StatusMark";
import css from "./Room.module.css";

const BITS = process.env.NEXT_PUBLIC_OMNI_BITS !== "off";
const sides = ["A", "B"];

export function CompareVideo({ id }: { id: string }) {
  const key = "omni-compare." + id;
  const refs = useRef<(HTMLVideoElement | null)[]>([]);
  const [names, namesSet] = useState(["", ""]);
  const [offset, change] = useState(() => localStorage.getItem(key) || "0");
  const [clock, sample] = useState([0, 0]);
  const [durations, lengths] = useState([0, 0]);
  const [playing, mark] = useState(false);
  const [error, warn] = useState("");
  const [busy, lock] = useState(true);
  const [audio, listen] = useState("Muted");
  const [waiting, stall] = useState("");
  const delta = Number(offset);
  const first = Math.max(0, -delta),
    last = Math.min(durations[0], durations[1] - delta);
  const loaded = durations.every((x) => x > 0 && Number.isFinite(x));
  const valid = loaded && offset !== "" && last > first;
  const drift = clock[1] - clock[0] - delta;
  const outOfSync = Math.abs(drift) > 0.15;

  useEffect(() => {
    const players = refs.current.slice();
    let alive = true;
    Promise.all(
      sides.map(async (side, i) => {
        const file = await localMedia<File>(key + side);
        if (alive && file && players[i]) {
          players[i]!.src = URL.createObjectURL(file);
          namesSet((old) => old.map((n, k) => (k === i ? file.name : n)));
        }
      }),
    )
      .catch(() => {
        if (alive) warn("Could not restore local videos. Choose them again.");
      })
      .finally(() => {
        if (alive) lock(false);
      });
    return () => {
      alive = false;
      for (const v of players)
        if (v) {
          v.pause();
          if (v.src.startsWith("blob:")) URL.revokeObjectURL(v.src);
        }
    };
  }, [key]);

  function pause() {
    refs.current.forEach((v) => v?.pause());
    mark(false);
  }

  function align() {
    const [a, b] = refs.current;
    if (!a || !b || !valid) return;
    const t =
      a.currentTime < first || a.currentTime >= last ? first : a.currentTime;
    a.currentTime = t;
    b.currentTime = t + delta;
    sample([t, t + delta]);
    stall("");
  }

  async function run() {
    align();
    try {
      await Promise.all(refs.current.map((v) => v!.play()));
      mark(true);
    } catch {
      pause();
      warn("Both players need playable files. Check the format and try again.");
    }
  }

  async function choose(i: number, file: File) {
    const v = refs.current[i];
    if (!v) return;
    pause();
    if (!file.type.startsWith("video/")) {
      warn("Select a video file.");
      return;
    }
    lock(true);
    try {
      await localMedia(key + sides[i], file);
      if (!v.isConnected) return;
      if (v.src.startsWith("blob:")) URL.revokeObjectURL(v.src);
      lengths((old) => old.map((n, k) => (k === i ? 0 : n)));
      namesSet((old) => old.map((n, k) => (k === i ? file.name : n)));
      v.src = URL.createObjectURL(file);
      stall("");
      warn("");
    } catch {
      warn("Could not save the video. Check free browser storage.");
    } finally {
      lock(false);
    }
  }

  async function clearPair() {
    pause();
    lock(true);
    try {
      await Promise.all(sides.map((s) => localMedia(key + s, null)));
      refs.current.forEach((v) => {
        if (!v) return;
        if (v.src.startsWith("blob:")) URL.revokeObjectURL(v.src);
        v.removeAttribute("src");
        v.load();
      });
      namesSet(["", ""]);
      sample([0, 0]);
      lengths([0, 0]);
      listen("Muted");
      warn("");
    } catch {
      warn("Some files could not be cleared. Try again.");
    } finally {
      lock(false);
    }
  }

  function tick() {
    const [a, b] = refs.current;
    if (!a || !b) return;
    sample([a.currentTime, b.currentTime]);
    if (
      playing &&
      valid &&
      (a.currentTime >= last || b.currentTime >= last + delta)
    )
      pause();
  }

  return (
    <section className={css.section} aria-label="Compare local videos">
      <div className={css.line} style={{ justifyContent: "space-between" }}>
        <div className={css.line} style={{ margin: 0, gap: 6 }}>
          <strong>Compare videos</strong>
          {busy && BITS && (
            <StatusMark status="running" size={13} color="var(--accent)" />
          )}
        </div>
        {names.some(Boolean) && (
          <button type="button" disabled={busy} onClick={clearPair}>
            <Trash2 size={13} aria-hidden />
            Clear pair
          </button>
        )}
      </div>

      <small>Local files only · separate from the room queue</small>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 190px), 1fr))",
          gap: 10,
          marginTop: 6,
        }}
      >
        {sides.map((side, i) => (
          <div
            key={side}
            style={{
              minWidth: 0,
              border: "1px solid var(--line)",
              borderRadius: 12,
              padding: 8,
              background: "color-mix(in srgb, var(--soft) 45%, var(--surface))",
              display: "grid",
              gap: 6,
            }}
          >
            <div
              className={css.line}
              style={{ margin: 0, justifyContent: "space-between" }}
            >
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 650,
                  letterSpacing: "0.04em",
                  color: "var(--muted)",
                }}
              >
                CLIP {side}
              </span>
              {durations[i] > 0 && (
                <time style={{ color: "var(--muted)" }}>
                  {timeLabel(clock[i])} / {timeLabel(durations[i])}
                </time>
              )}
            </div>

            <video
              ref={(el) => {
                refs.current[i] = el;
              }}
              aria-label={"Preview " + side}
              className={css.video}
              style={{ borderRadius: 8, minHeight: names[i] ? 110 : 72 }}
              muted={audio !== side}
              playsInline
              preload="auto"
              onTimeUpdate={tick}
              onSeeked={tick}
              onEnded={pause}
              onWaiting={() => stall(side)}
              onPlaying={() => stall((old) => (old === side ? "" : old))}
              onError={(e) => {
                if (!e.currentTarget.hasAttribute("src")) return;
                pause();
                lengths((old) => old.map((d, k) => (k === i ? 0 : d)));
                warn(
                  "Video " + side + " cannot play. Choose a supported file.",
                );
              }}
              onLoadedMetadata={(e) => {
                const d = e.currentTarget.duration;
                lengths((old) => old.map((n, k) => (k === i ? d : n)));
                tick();
              }}
            />

            <label className={css.import} style={{ justifyContent: "center" }}>
              Video {side}
              <input
                type="file"
                aria-label={"Video " + side}
                disabled={busy}
                accept="video/*"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void choose(i, f);
                  e.target.value = "";
                }}
              />
            </label>

            <small
              style={{
                display: "block",
                margin: 0,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {names[i] || "No file loaded"}
            </small>

            <input
              style={{ width: "100%" }}
              type="range"
              aria-label={"Seek video " + side}
              disabled={!durations[i]}
              min={0}
              max={durations[i] || 1}
              step={0.01}
              value={clock[i]}
              onChange={(e) => {
                pause();
                refs.current[i]!.currentTime = e.target.valueAsNumber;
                tick();
              }}
            />
          </div>
        ))}
      </div>

      <div
        className={css.line}
        style={{
          marginTop: 10,
          padding: 8,
          borderRadius: 10,
          border: "1px solid var(--line)",
          background: "var(--soft)",
        }}
      >
        <label style={{ gap: 6 }}>
          B offset (s)
          <input
            aria-label="B offset in seconds"
            type="number"
            step="0.1"
            style={{ width: 76, fontVariantNumeric: "tabular-nums" }}
            value={offset}
            onChange={(e) => {
              pause();
              change(e.target.value);
              localStorage.setItem(key, e.target.value);
            }}
          />
        </label>
        <label style={{ gap: 6 }}>
          Audio
          <select value={audio} onChange={(e) => listen(e.target.value)}>
            {["Muted", ...sides].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <span className={css.fill} />
        <button
          type="button"
          className="primary"
          disabled={!valid || busy}
          onClick={playing ? pause : run}
        >
          {playing ? <Pause size={14} aria-hidden /> : <Play size={14} aria-hidden />}
          {playing ? "Pause both" : "Play both"}
        </button>
        <button type="button" disabled={!valid || busy} onClick={align}>
          <RefreshCw size={13} aria-hidden />
          Resync
        </button>
      </div>

      {error && <p role="alert">{error}</p>}

      {loaded &&
        (valid ? (
          <div
            role="status"
            aria-live="polite"
            className={css.line}
            style={{ margin: "8px 0 0", gap: 8 }}
          >
            <span
              className={css.statusChip}
              data-tone={waiting || outOfSync ? "warn" : "ok"}
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              {BITS ? (
                <StatusMark
                  status={waiting ? "running" : outOfSync ? "failed" : "done"}
                  size={12}
                  color="var(--warn)"
                  errorColor="var(--warn)"
                  doneColor="var(--ok)"
                  strike={false}
                />
              ) : null}
              {waiting
                ? "Buffering " + waiting
                : outOfSync
                  ? "Out of sync"
                  : "Synced"}
            </span>
            <small style={{ margin: 0, fontVariantNumeric: "tabular-nums" }}>
              {waiting ? "Buffering " + waiting + " · " : ""}
              {outOfSync ? "Out of sync · " : ""}Drift{" "}
              {Math.round(drift * 1000)} ms · B follows A plus the offset.
            </small>
          </div>
        ) : (
          <div role="status" className={css.emptyState} style={{ marginTop: 8 }}>
            <small style={{ margin: 0 }}>
              No shared time. Adjust the offset.
            </small>
          </div>
        ))}
    </section>
  );
}
