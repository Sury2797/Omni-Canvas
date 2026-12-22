"use client";
import Transcriber from "./Transcriber";
import { product } from "../lib/air";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  AudioLines,
  Check,
  Copy,
  ExternalLink,
  FileAudio,
  Link2,
  ListMusic,
  Pause,
  Play,
  Repeat1,
  Share2,
  SkipBack,
  SkipForward,
  Smartphone,
  Columns2,
  Subtitles,
  Volume2,
  X,
} from "lucide-react";
import type { Scope, Track, RoomView } from "../lib/room";
import {
  deviceKey,
  exchange,
  newId,
  RoomError,
  timeLabel,
  youtubeAPI,
  type YoutubePlayer,
} from "../lib/roomClient";
import {
  parseCaptions,
  exportCaptions,
  localMedia,
  sampleTrack,
  youtubeId,
  type Transcript,
} from "../lib/roomMedia";
import { cloneElement, type ReactElement } from "react";
import LatticeLoader from "./bits/LatticeLoader";
import StatusMark from "./bits/StatusMark";
import WarmTooltip, { WarmTooltipGroup } from "./bits/WarmTooltip";
import { CompareVideo } from "./CompareVideo";
import { Lesson } from "./Lesson";
import css from "./Room.module.css";

const BITS = process.env.NEXT_PUBLIC_OMNI_BITS !== "off";

function Tip({
  content,
  children,
}: {
  content: string;
  children: ReactElement<Record<string, unknown>>;
}) {
  if (!BITS) return cloneElement(children, { title: content });
  return (
    <WarmTooltip
      content={content}
      side="top"
      size="sm"
      surfaceColor="var(--surface)"
      inkColor="var(--ink)"
      radius={8}
      gap={6}
    >
      {children}
    </WarmTooltip>
  );
}

type Signal = { playing: boolean; bands: number[] };
type Send = (action: string, params?: object) => Promise<RoomView | undefined>;
type RoomProps = {
  id: string;
  remote: boolean;
  detach: () => void;
  query: string;
  invitation?: string;
};
type Session = { token: string; client: string };
function failure(e: unknown) {
  return e instanceof Error
    ? e.message
    : "Check your connection and try again.";
}
function useRoom(id: string, remote: boolean, invitation?: string) {
  const [view, set] = useState<RoomView>();
  const [problem, error] = useState("");
  const [notice, tell] = useState("");
  const [retry, bump] = useState(0);
  const auth = useRef<Session | undefined>(undefined);
  const signal = useRef<Signal>({ playing: false, bands: [] });
  const updateSignal = useCallback((s: Signal) => {
    signal.current = s;
  }, []);
  const revision = useRef(0);
  const queue = useRef(Promise.resolve());
  const outstanding = useRef(new Set<string>());
  const stop = useRef(false);
  const save = useCallback((v: RoomView) => {
    if (v.role === "host")
      revision.current = Math.max(v.revision, revision.current);
    set((last) => (last && last.version > v.version ? last : v));
  }, []);
  const handle = useCallback((e: unknown) => {
    if (e instanceof RoomError && e.status === 403) {
      stop.current = true;
      set(undefined);
    }
    error(failure(e));
  }, []);
  const send: Send = useCallback(
    async (action, params) => {
      const session = auth.current;
      const key = JSON.stringify([action, params]);
      if (!session || stop.current || outstanding.current.has(key)) return;
      outstanding.current.add(key);
      const previous = queue.current;
      let finish!: () => void;
      queue.current = new Promise<void>((resolve) => {
        finish = resolve;
      });
      await previous;
      if (session !== auth.current || stop.current) {
        outstanding.current.delete(key);
        finish();
        return;
      }
      tell("");
      try {
        const result = await exchange(
          id,
          session.token,
          session.client,
          remote && action === "next" ? "detachedNext" : action,
          params,
        );
        if (session === auth.current && !stop.current) {
          save(result);
          error("");
          return result;
        }
      } catch (e) {
        handle(e);
      } finally {
        outstanding.current.delete(key);
        finish();
      }
    },
    [id, remote, handle, save],
  );
  useEffect(() => {
    let cancelled = false,
      timer = 0;
    let release: (() => void) | undefined;
    async function connect() {
      try {
        const session = (auth.current = {
          token: invitation || deviceKey("owner." + id),
          client: invitation ? deviceKey("visitor") : newId(),
        });
        stop.current = false;
        let opened = false;
        async function poll() {
          if (cancelled || stop.current) return;
          const action = invitation
            ? "read"
            : remote
              ? "detached"
              : opened
                ? "pulse"
                : "open";
          try {
            const next = await exchange(
              id,
              session.token,
              session.client,
              action,
              action === "pulse"
                ? { ...signal.current, revision: revision.current }
                : undefined,
            );
            if (cancelled || stop.current) return;
            save(next);
            if (!opened) error("");
            opened = true;
          } catch (e) {
            if (cancelled) return;
            handle(e);
            opened = false;
          }
          timer = window.setTimeout(poll, action === "open" ? 10 : 950);
        }
        if (!invitation && !remote && navigator.locks) {
          await navigator.locks.request(
            "omni-room-" + id,
            { ifAvailable: true },
            async (lock) => {
              if (cancelled) return;
              if (!lock) {
                error(
                  "This room is playing in another window. Close that window to take over.",
                );
                return;
              }
              void poll();
              await new Promise<void>((resolve) => {
                release = resolve;
              });
            },
          );
        } else void poll();
      } catch (e) {
        if (!cancelled) handle(e);
      }
    }
    timer = window.setTimeout(connect, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      release?.();
      auth.current = undefined;
    };
  }, [id, remote, invitation, save, handle, retry]);
  return {
    view,
    send,
    problem,
    notice,
    tell,
    signal: updateSignal,
    retry: () => bump((n) => n + 1),
  };
}

function Spectrum({ bands }: { bands: number[] }) {
  return (
    <div className={css.spectrum} aria-hidden>
      {Array.from({ length: 40 }, (_, i) => (
        <i
          key={i}
          style={{ height: Math.max(3, (bands[i] || 0) / 2.65) + "%" }}
        />
      ))}
    </div>
  );
}

function PublicRoom({ view, send }: { view: RoomView; send: Send }) {
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  return (
    <div className={css.public}>
      <div className={css.cover}>
        <div className={css.line} style={{ justifyContent: "space-between" }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <AudioLines size={15} aria-hidden />
            {view.online
              ? view.playing
                ? "Playing on host"
                : "Host paused"
              : "Host offline"}
          </span>
          {BITS ? (
            <StatusMark
              status={
                !view.online ? "failed" : view.playing ? "running" : "pending"
              }
              size={13}
              color="var(--muted)"
              doneColor="var(--ok)"
              errorColor="var(--bad)"
              strike={false}
            />
          ) : null}
        </div>
        <strong>{view.title}</strong>
        {view.role !== "remote" && <Spectrum bands={view.bands} />}
      </div>
      {view.role === "remote" && (
        <button
          type="button"
          className={"primary " + css.big}
          disabled={!view.online || view.pending || pending}
          onClick={async () => {
            setPending(true);
            await send("next", { revision: view.revision });
            setPending(false);
          }}
        >
          <SkipForward size={21} aria-hidden />
          {view.pending ? "Waiting for host" : "Next"}
        </button>
      )}
      {view.role === "guest" && (
        <form
          className={css.form}
          onSubmit={async (e) => {
            e.preventDefault();
            setPending(true);
            if (await send("request", { title, message })) {
              setTitle("");
              setMessage("");
              setSent(true);
            }
            setPending(false);
          }}
        >
          <label>
            Song title
            <input
              required
              value={title}
              maxLength={160}
              list="song-choices"
              placeholder="Choose a song or suggest one"
              onChange={(e) => {
                setSent(false);
                setTitle(e.target.value);
              }}
            />
          </label>
          <datalist id="song-choices">
            {view.tracks.map((t, i) => (
              <option value={t.title} key={i} />
            ))}
          </datalist>
          <label>
            Private message
            <textarea
              value={message}
              maxLength={500}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Only the host can read this"
            />
          </label>
          <button
            type="submit"
            className="primary"
            disabled={pending || view.wait > 0}
          >
            {view.wait ? "Wait " + view.wait + "s" : "Send request"}
          </button>
          {sent && (
            <span role="status" aria-live="polite">
              Request sent for approval.
            </span>
          )}
        </form>
      )}
    </div>
  );
}

function LinkCard({
  scope,
  url,
  send,
}: {
  scope: Scope;
  url: string;
  send: Send;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [feedback, note] = useState("");
  const embed =
    '<iframe title="' +
    product +
    " " +
    scope +
    '" src="' +
    url +
    '" width="360" height="540" referrerpolicy="no-referrer"></iframe>';
  useEffect(() => {
    if (url && canvas.current)
      void import("qrcode")
        .then(({ default: qr }) => {
          if (canvas.current)
            return qr.toCanvas(canvas.current, url, { width: 126, margin: 2 });
        })
        .catch(() => note("QR unavailable. Use the link."));
  }, [url]);
  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      note("Copied");
    } catch {
      note("Select the link and copy manually.");
    }
  };
  return (
    <div
      className={css.section}
      style={{
        border: "1px solid var(--line)",
        borderRadius: 12,
        padding: 12,
        margin: "8px 0",
        background: "color-mix(in srgb, var(--soft) 40%, var(--surface))",
      }}
    >
      <div className={css.line} style={{ margin: "0 0 4px" }}>
        <b>
          {scope === "remote"
            ? "Phone remote"
            : scope === "guest"
              ? "Guest form"
              : "Audience"}
        </b>
        <span
          className={css.statusChip}
          data-tone={url ? "ok" : "muted"}
          style={{
            fontSize: 11,
            padding: "1px 7px",
            borderRadius: 999,
            border: url
              ? "1px solid color-mix(in srgb, var(--accent) 45%, var(--line))"
              : "1px solid var(--line)",
            background: url
              ? "color-mix(in srgb, var(--accent) 12%, transparent)"
              : "var(--soft)",
            color: url ? "var(--accent)" : "var(--muted)",
          }}
        >
          {url ? "Active" : "Off"}
        </span>
        <span className={css.fill} />
        {!url ? (
          <button
            type="button"
            className="primary"
            onClick={() => send("grant", { scope })}
          >
            Create {scope} link
          </button>
        ) : (
          <button type="button" onClick={() => send("revoke", { scope })}>
            Revoke {scope}
          </button>
        )}
      </div>
      <small>
        {
          {
            guest:
              "Track titles, current sound levels and private requests to the host.",
            remote: "Current title, host status and Next only.",
            audience: "Current title and sound levels. No controls.",
          }[scope]
        }
      </small>
      {url && (
        <>
          <div
            className={css.line}
            style={{ alignItems: "flex-start", gap: 10 }}
          >
            <div
              className={css.qrFrame}
              style={{
                background: "#ffffff",
                padding: 6,
                borderRadius: 10,
                border: "1px solid var(--line)",
                flexShrink: 0,
                lineHeight: 0,
              }}
            >
              <canvas
                ref={canvas}
                aria-label={scope + " QR code"}
                style={{ maxWidth: 112, borderRadius: 4, display: "block" }}
              />
            </div>
            <div className={css.fill}>
              <input
                aria-label={scope + " link"}
                value={url}
                readOnly
                style={{
                  width: "100%",
                  fontFamily:
                    "var(--font-mono, 'Geist Mono Variable', monospace)",
                  fontSize: 12,
                }}
                onFocus={(e) => e.target.select()}
              />
              <div className={css.line}>
                <a rel="noreferrer" href={url} target="_blank">
                  <ExternalLink size={14} aria-hidden /> Open
                </a>
                <button
                  type="button"
                  aria-label={"Copy " + scope + " link"}
                  onClick={() => copy(url)}
                >
                  <Copy size={14} aria-hidden /> Copy
                </button>
                {scope !== "remote" && (
                  <button type="button" onClick={() => copy(embed)}>
                    Copy embed
                  </button>
                )}
              </div>
              {feedback && (
                <small
                  role="status"
                  aria-live="polite"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    color: feedback === "Copied" ? "var(--accent)" : undefined,
                  }}
                >
                  {BITS && feedback === "Copied" ? (
                    <StatusMark
                      status="done"
                      size={12}
                      doneColor="var(--accent)"
                      strike={false}
                    />
                  ) : null}
                  {feedback}
                </small>
              )}
            </div>
          </div>
          {["localhost", "127.0.0.1", "[::1]"].includes(location.hostname) && (
            <small style={{ fontSize: 11.5, opacity: 0.82, margin: "4px 0 0" }}>
              Localhost links work on this computer only. A phone needs a
              reachable host URL.
            </small>
          )}
        </>
      )}
    </div>
  );
}

function Requests({
  view,
  send,
  query,
}: {
  view: RoomView;
  send: Send;
  query: string;
}) {
  const [seconds, setSeconds] = useState(
    query.match(/(\d+)\s*(?:second|sec|s\b)/i)?.[1] ?? String(view.cooldown),
  );
  const [preview, test] = useState(0);
  useEffect(() => {
    if (preview > 0) {
      const timer = setTimeout(() => test(preview - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [preview]);
  return (
    <>
      <form
        className={css.line}
        onSubmit={(e) => {
          e.preventDefault();
          void send("rule", { cooldown: Number(seconds) });
        }}
      >
        <label>
          Cooldown{" "}
          <input
            type="number"
            min={0}
            max={3600}
            required
            aria-label="Cooldown in seconds"
            value={seconds}
            onChange={(e) => setSeconds(e.target.value)}
          />{" "}
          s
        </label>
        <button
          type="button"
          onClick={() => test(Number(seconds))}
          disabled={preview > 0}
        >
          {preview ? "Wait " + preview + "s" : "Test button"}
        </button>
        <button type="submit" className="primary">
          Apply cooldown
        </button>
      </form>
      <small>
        Live rule · {view.cooldown}s per guest browser. Messages are private.
      </small>
      {!view.requests.length && (
        <div
          className={css.emptyState}
          style={{
            border: "1px dashed var(--line)",
            borderRadius: 12,
            padding: "14px 16px",
            marginTop: 8,
            background: "color-mix(in srgb, var(--soft) 35%, transparent)",
            color: "var(--muted)",
          }}
        >
          <p style={{ margin: 0 }}>
            Open Share to create a guest form. Requests will appear here.
          </p>
        </div>
      )}
      {view.requests.map((r) => (
        <div
          className={css.section}
          key={r.id}
          style={{
            border: "1px solid var(--line)",
            borderRadius: 12,
            padding: 10,
            margin: "8px 0",
            background:
              r.status === "waiting"
                ? "color-mix(in srgb, var(--accent) 6%, var(--surface))"
                : "var(--surface)",
          }}
        >
          <div className={css.line} style={{ margin: 0 }}>
            <strong style={{ minWidth: 0 }}>{r.title}</strong>
            <span className={css.fill} />
            <span
              className={css.statusChip}
              data-tone={
                r.status === "waiting"
                  ? "warn"
                  : r.status === "approved"
                    ? "ok"
                    : "muted"
              }
              style={{
                fontSize: 11,
                fontWeight: 550,
                padding: "1px 8px",
                borderRadius: 999,
                border:
                  r.status === "waiting"
                    ? "1px solid color-mix(in srgb, var(--warn) 45%, var(--line))"
                    : r.status === "approved"
                      ? "1px solid color-mix(in srgb, var(--accent) 45%, var(--line))"
                      : "1px solid var(--line)",
                background:
                  r.status === "waiting"
                    ? "color-mix(in srgb, var(--warn) 12%, transparent)"
                    : r.status === "approved"
                      ? "color-mix(in srgb, var(--accent) 12%, transparent)"
                      : "var(--soft)",
                color:
                  r.status === "waiting"
                    ? "var(--warn)"
                    : r.status === "approved"
                      ? "var(--accent)"
                      : "var(--muted)",
              }}
            >
              {r.status}
            </span>
          </div>
          {r.message && <p style={{ margin: "6px 0" }}>{r.message}</p>}
          {r.status === "waiting" && (
            <form
              className={css.line}
              onSubmit={(e) => {
                e.preventDefault();
                void send("approve", {
                  request: r.id,
                  track: new FormData(e.currentTarget).get("track"),
                });
              }}
            >
              <select
                name="track"
                required
                aria-label="Match to library"
                defaultValue={
                  view.tracks.find(
                    (t) => t.title.toLowerCase() === r.title.toLowerCase(),
                  )?.id || ""
                }
              >
                <option value="">Match a recording…</option>
                {view.tracks.map((t) => (
                  <option value={t.id} key={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
              <button type="submit" className="primary">
                <Check size={14} aria-hidden />
                Approve
              </button>
              <button
                type="button"
                onClick={() => send("decline", { request: r.id })}
              >
                <X size={14} aria-hidden />
                Decline
              </button>
            </form>
          )}
        </div>
      ))}
    </>
  );
}

function TranscriptPanel({
  duration,
  storage,
  study,
  transcripts,
  trackFile,
  choose,
  active,
  save,
  seek,
  position,
}: {
  duration: number;
  storage: string;
  study: boolean;
  transcripts: Transcript[];
  trackFile?: () => Promise<Blob | undefined>;
  choose: (n: number) => void;
  active: number;
  save: (t: Transcript) => Promise<void>;
  seek: (t: number) => void;
  position: number;
}) {
  const [error, report] = useState("");
  const [learning, learn] = useState(study);
  const [search, filter] = useState("");
  const current = transcripts[active];
  const matches = current?.cues.filter((c) =>
    c.text.toLowerCase().includes(search.toLowerCase()),
  );
  function download(format: "vtt" | "srt") {
    try {
      const text = exportCaptions(current.cues, format);
      if (JSON.stringify(parseCaptions(text)) !== JSON.stringify(current.cues))
        throw Error("Caption verification failed.");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([text], { type: "text/plain;charset=utf-8" }),
      );
      a.download = "captions." + format;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (e) {
      report(failure(e));
    }
  }
  return (
    <>
      {trackFile && (
        <Transcriber
          label="Automatic captions"
          track={trackFile}
          saveTrack={save}
        />
      )}
      <form
        className={css.line}
        onSubmit={async (e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const file = data.get("file") as File;
          try {
            if (file.size > 2_000_000) throw Error("Choose a file up to 2 MB.");
            const cues = parseCaptions(await file.text());
            await save({
              name: file.name,
              language: String(data.get("language")),
              cues,
            });
            report("");
          } catch (e) {
            report(failure(e));
          }
        }}
      >
        <input
          aria-label="Caption file"
          type="file"
          name="file"
          accept=".srt,.vtt"
          required
        />
        <input
          name="language"
          required
          aria-label="Caption language"
          placeholder="Language"
          maxLength={30}
        />
        <button type="submit">Add captions</button>
      </form>
      {error && <span role="alert">{error}</span>}
      {!current ? (
        <div
          className={css.emptyState}
          style={{
            border: "1px dashed var(--line)",
            borderRadius: 12,
            padding: "14px 16px",
            marginTop: 8,
            background: "color-mix(in srgb, var(--soft) 35%, transparent)",
            color: "var(--muted)",
          }}
        >
          <p style={{ margin: 0 }}>
            No transcript loaded. Import an authorized SRT or WebVTT file for
            this track. Player captions are separate.
          </p>
        </div>
      ) : (
        <>
          <div className={css.line}>
            <select
              aria-label="Transcript"
              value={active}
              onChange={(e) => choose(Number(e.target.value))}
            >
              {transcripts.map((t, i) => (
                <option key={i} value={i}>
                  {t.language} · {t.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              aria-pressed={learning}
              onClick={() => learn(!learning)}
            >
              {learning ? "Show cues" : "Study chapters"}
            </button>
            <button type="button" onClick={() => download("srt")}>
              SRT
            </button>
            <button type="button" onClick={() => download("vtt")}>
              VTT
            </button>
          </div>
          <input
            type="search"
            placeholder="Search captions…"
            value={search}
            onChange={(e) => filter(e.target.value)}
          />
          {!matches?.length && (
            <p role="status" aria-live="polite">
              No matches in this track.
            </p>
          )}
          {learning ? (
            <Lesson
              key={active}
              storage={storage + ".study." + active}
              duration={duration}
              cues={current.cues}
              seek={seek}
              topic={search}
            />
          ) : (
            matches?.map((c, i) => (
              <button
                type="button"
                className={css.cue}
                key={i}
                disabled={!duration || c.start >= duration}
                aria-current={position >= c.start && position < c.end}
                onClick={() => seek(c.start)}
              >
                <time>{timeLabel(c.start)}</time>
                {c.text}
              </button>
            ))
          )}
        </>
      )}
    </>
  );
}

type Keys = { seek: (s: number) => void; volume: number; rate: number };
type PlayerProps = {
  id: string;
  track: Track;
  signal: (s: Signal) => void;
  jump: (key: string) => void;
  auto: boolean;
  detach: () => void;
  study: boolean;
  captions: boolean;
  repeat: boolean;
  toggle: () => void;
};
function Player({
  id,
  track,
  signal,
  jump,
  auto,
  detach,
  captions,
  study,
  repeat,
  toggle,
}: PlayerProps) {
  const key = "omni-position." + id + "." + track.id;
  const settings = "omni-settings." + id;
  const video = useRef<HTMLVideoElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const youtube = useRef<YoutubePlayer | undefined>(undefined);
  const audio = useRef<AudioContext | undefined>(undefined);
  const analyser = useRef<AnalyserNode | undefined>(undefined);
  const [duration, length] = useState(0);
  const [position, display] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [ready, loaded] = useState(false);
  const [warning, warn] = useState("");
  const [bands, draw] = useState<number[]>([]);
  const [transcripts, update] = useState<Transcript[]>([]);
  const [index, choose] = useState(0);
  const [cc, setCc] = useState(true);
  const [volume, setVolume] = useState(() =>
    Number(localStorage.getItem(settings + ".volume") ?? 0.65),
  );
  const [rate, setRate] = useState(() =>
    Number(localStorage.getItem(settings + ".rate") ?? 1),
  );
  const [loadYoutube, connect] = useState(auto);
  const [attempt, again] = useState(0);
  const repeatRef = useRef(repeat);
  const end = useRef(jump);
  const controls = useRef<Keys>({ volume, rate, seek: () => {} });
  useEffect(() => {
    end.current = jump;
    repeatRef.current = repeat;
  }, [jump, repeat]);
  const cue =
    cc &&
    transcripts[index]?.cues.find(
      (c) => position >= c.start && position < c.end,
    );
  const seek = useCallback(
    (s: number) => {
      if (!Number.isFinite(s)) return;
      if (youtube.current) youtube.current.seekTo(s, true);
      else if (video.current) video.current.currentTime = s;
      display(s);
      localStorage.setItem(key, String(s));
    },
    [key],
  );
  useEffect(() => {
    controls.current = { volume, rate, seek };
    if (video.current) {
      video.current.volume = volume;
      video.current.playbackRate = rate;
    }
    youtube.current?.setVolume?.(volume * 100);
    youtube.current?.setPlaybackRate?.(rate);
    localStorage.setItem(settings + ".volume", String(volume));
    localStorage.setItem(settings + ".rate", String(rate));
  }, [settings, volume, rate, seek]);
  const playback = useCallback(
    (state: boolean) => {
      signal({ playing: state, bands: [] });
      if (!state) draw([]);
      setPlaying(state);
    },
    [signal],
  );
  function activateAudio() {
    const player = video.current;
    if (!player || !window.AudioContext) return;
    if (!audio.current) {
      const context = (audio.current = new AudioContext());
      const node = (analyser.current = context.createAnalyser());
      node.fftSize = 1024;
      node.smoothingTimeConstant = 0.76;
      context
        .createMediaElementSource(player)
        .connect(node)
        .connect(context.destination);
    }
    void audio.current.resume();
  }
  const play = useCallback(() => {
    warn("");
    if (track.youtube) {
      if (youtube.current?.playVideo) youtube.current.playVideo();
      else connect(true);
      return;
    }
    if (!video.current) return;
    try {
      activateAudio();
    } catch {
      warn("Audio analysis unavailable.");
    }
    void video.current
      .play()
      .catch(() => warn("Playback paused. Press Play to continue."));
  }, [track.youtube]);
  function pause() {
    if (track.youtube) youtube.current?.pauseVideo();
    else video.current?.pause();
  }
  useEffect(() => {
    let alive = true,
      src = "",
      timer = 0,
      deadline = 0;
    const media = video.current;
    void localMedia<Transcript[]>(key + ".captions")
      .then((ts) => {
        if (alive && ts) {
          update(ts);
          const saved = Number(localStorage.getItem(key + ".language"));
          if (Number.isInteger(saved) && ts[saved]) choose(saved);
        }
      })
      .catch((e) => warn(failure(e)));
    function finished() {
      localStorage.removeItem(key);
      if (repeatRef.current) {
        controls.current.seek(0);
        play();
      } else end.current("next");
    }
    async function setup() {
      try {
        const resume = auto ? 0 : Number(localStorage.getItem(key) || 0);
        if (track.youtube) {
          if (!loadYoutube) return;
          const api = await youtubeAPI();
          if (!alive || !frame.current) return;
          const container = document.createElement("div");
          frame.current.replaceChildren(container);
          deadline = window.setTimeout(() => {
            if (alive)
              warn("YouTube is taking too long. Open the original or skip.");
          }, 15000);
          const yt = (youtube.current = new api.Player(container, {
            width: "100%",
            height: "100%",
            videoId: track.youtube,
            playerVars: { playsinline: 1, origin: location.origin },
            events: {
              onReady: () => {
                if (!alive) return;
                clearTimeout(deadline);
                loaded(true);
                yt.setVolume(controls.current.volume * 100);
                yt.setPlaybackRate(controls.current.rate);
                if (resume) yt.seekTo(resume, true);
                yt.playVideo();
                timer = window.setInterval(() => {
                  const current = yt.getCurrentTime();
                  display(current);
                  length(yt.getDuration() || 0);
                  if (current > 0) localStorage.setItem(key, String(current));
                }, 500);
              },
              onStateChange: ({ data }: { data: number }) => {
                if (!alive) return;
                playback(data === 1);
                if (data === 0) finished();
              },
              onError: () => {
                if (alive) {
                  clearTimeout(deadline);
                  warn("Embedding failed. Open the original or skip.");
                }
              },
              onAutoplayBlocked: () => {
                if (alive)
                  warn("Press Play in the YouTube player to continue.");
              },
            },
          }));
          return;
        }
        if (!media) return;
        const file =
          track.sample != null
            ? sampleTrack(track.sample)
            : await localMedia<Blob>(track.id);
        if (!alive) return;
        if (!file)
          throw Error(
            "This file is missing on this device. Reimport it or skip.",
          );
        src = URL.createObjectURL(file);
        media.onloadedmetadata = () => {
          if (!alive) return;
          length(media.duration);
          if (resume > 0 && resume < media.duration) {
            media.currentTime = resume;
            display(resume);
          }
          media.volume = controls.current.volume;
          media.playbackRate = controls.current.rate;
          loaded(true);
          if (auto) play();
        };
        media.onended = finished;
        media.ontimeupdate = () => {
          if (!media.ended) {
            display(media.currentTime);
            localStorage.setItem(key, String(media.currentTime));
          }
        };
        media.src = src;
      } catch (e) {
        if (alive) warn(failure(e));
      }
    }
    void setup();
    return () => {
      alive = false;
      clearTimeout(deadline);
      clearInterval(timer);
      if (media) {
        media.ontimeupdate = media.onended = media.onloadedmetadata = null;
        media.pause();
        media.removeAttribute("src");
        media.load();
      }
      if (src) URL.revokeObjectURL(src);
      youtube.current?.destroy?.();
      youtube.current = undefined;
      if (audio.current) void audio.current.close();
      audio.current = undefined;
      analyser.current = undefined;
      signal({ playing: false, bands: [] });
    };
  }, [
    key,
    auto,
    attempt,
    loadYoutube,
    play,
    playback,
    signal,
    track.id,
    track.sample,
    track.youtube,
  ]);
  useEffect(() => {
    if (!playing || track.youtube) return;
    const fft = new Uint8Array(512);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = setInterval(
      () => {
        if (!analyser.current || document.hidden) return;
        analyser.current.getByteFrequencyData(fft);
        const bands = Array.from(
          { length: 40 },
          (_, i) => fft[Math.floor(1 + i * i * 0.09)],
        );
        signal({ playing: true, bands });
        draw(bands);
      },
      reduced ? 500 : 65,
    );
    return () => clearInterval(timer);
  }, [playing, track.youtube, signal]);
  return (
    <>
      <div className={css.cover}>
        <div className={css.line} style={{ justifyContent: "space-between" }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <AudioLines size={15} aria-hidden />
            {track.youtube
              ? "YouTube"
              : track.sample != null
                ? "Original sample"
                : "On this device"}
          </span>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "1px 8px",
              borderRadius: 999,
              border: "1px solid rgba(255,255,255,0.16)",
              background: "rgba(255,255,255,0.06)",
              fontSize: 11.5,
            }}
          >
            {BITS ? (
              <StatusMark
                status={playing ? "running" : ready ? "done" : "pending"}
                size={12}
                color="var(--muted)"
                doneColor="var(--ok)"
                strike={false}
              />
            ) : null}
            {playing
              ? "Playing"
              : ready
                ? "Paused"
                : track.youtube
                  ? "Ready to connect"
                  : "Loading…"}
          </span>
        </div>
        <strong>{track.title}</strong>
        {track.youtube ? (
          <div className={css.line}>
            <a
              href={"https://www.youtube.com/watch?v=" + track.youtube}
              target="_blank"
              rel="noreferrer"
            >
              Open original <ExternalLink size={14} aria-hidden />
            </a>
            {!loadYoutube && <span>Play connects to YouTube</span>}
          </div>
        ) : (
          !track.video && <Spectrum bands={bands} />
        )}
      </div>
      {track.youtube ? (
        loadYoutube && <div className={css.frame} ref={frame} />
      ) : (
        <video
          ref={video}
          className={track.video ? css.video : css.hidden}
          playsInline
          preload="metadata"
          onPlaying={() => playback(true)}
          onPause={() => playback(false)}
          onWaiting={() => playback(false)}
          onError={() => {
            if (video.current?.getAttribute("src"))
              warn("Could not decode the file. Try another format or skip.");
          }}
        />
      )}
      {cue && <div className={css.caption}>{cue.text}</div>}
      {warning && (
        <div role="alert" className={css.line}>
          {warning}
          {track.youtube && (
            <button
              type="button"
              onClick={() => {
                warn("");
                again((n) => n + 1);
              }}
            >
              Retry
            </button>
          )}
        </div>
      )}
      <div className={css.seek}>
        <time>{timeLabel(position)}</time>
        <input
          type="range"
          aria-label="Seek"
          min={0}
          max={Number.isFinite(duration) ? duration : 0}
          step={0.1}
          disabled={!duration}
          value={Math.min(position, duration) || 0}
          onChange={(e) => seek(e.target.valueAsNumber)}
        />
        <time>{timeLabel(duration)}</time>
      </div>
      <div className={css.controls}>
        {(() => {
          const transport = (
            <>
              <Tip content="Previous track">
                <button
                  type="button"
                  aria-label="Previous"
                  onClick={() => jump("previous")}
                >
                  <SkipBack size={17} aria-hidden />
                </button>
              </Tip>
              <Tip content={playing ? "Pause" : "Play"}>
                <button
                  type="button"
                  aria-label={playing ? "Pause" : "Play"}
                  className={"primary " + css.play}
                  disabled={!ready && !track.youtube}
                  onClick={playing ? pause : play}
                >
                  {playing ? (
                    <Pause size={20} aria-hidden />
                  ) : (
                    <Play size={20} aria-hidden />
                  )}
                </button>
              </Tip>
              <Tip content="Next · drag to detach remote">
                <button
                  type="button"
                  draggable
                  aria-label="Next"
                  onDragStart={(e) => {
                    e.dataTransfer.setData("application/omni-remote", id);
                    e.dataTransfer.effectAllowed = "copy";
                    e.stopPropagation();
                  }}
                  onClick={() => jump("next")}
                >
                  <SkipForward size={17} aria-hidden />
                </button>
              </Tip>
              <Tip content={repeat ? "Repeating track" : "Repeat track"}>
                <button
                  type="button"
                  aria-label="Repeat track"
                  aria-pressed={repeat}
                  onClick={toggle}
                >
                  <Repeat1 size={16} aria-hidden />
                </button>
              </Tip>
              <select
                aria-label="Playback speed"
                value={rate}
                onChange={(e) => setRate(Number(e.target.value))}
              >
                {[0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => (
                  <option key={r} value={r}>
                    {r}×
                  </option>
                ))}
              </select>
              <label className={css.volume}>
                <Volume2 size={16} aria-hidden />
                <input
                  type="range"
                  aria-label="Volume"
                  min={0}
                  max={1}
                  step={0.01}
                  value={volume}
                  onChange={(e) => setVolume(e.target.valueAsNumber)}
                />
              </label>
              {!!transcripts.length && (
                <Tip content={cc ? "Hide captions" : "Show captions"}>
                  <button
                    type="button"
                    aria-label="Show captions"
                    aria-pressed={cc}
                    onClick={() => setCc((v) => !v)}
                  >
                    CC
                  </button>
                </Tip>
              )}
              <Tip content="Detach remote window">
                <button type="button" onClick={detach}>
                  <Smartphone size={16} aria-hidden />
                  Remote
                </button>
              </Tip>
            </>
          );
          return BITS ? (
            <WarmTooltipGroup delay={300} warmWindow={500}>
              {transport}
            </WarmTooltipGroup>
          ) : (
            transport
          );
        })()}
      </div>
      {captions && (
        <TranscriptPanel
          key={key + String(study)}
          trackFile={
            track.youtube || track.sample !== undefined
              ? undefined
              : async () => {
                  // Advancing the queue unmounts this track's caption worker.
                  pause();
                  return (await localMedia<Blob>(track.id)) ?? undefined;
                }
          }
          transcripts={transcripts}
          active={index}
          duration={duration}
          storage={key}
          study={study}
          choose={(i) => {
            choose(i);
            localStorage.setItem(key + ".language", String(i));
          }}
          position={position}
          seek={seek}
          save={async (t) => {
            const next = [...transcripts, t];
            await localMedia(key + ".captions", next);
            update(next);
            choose(next.length - 1);
            localStorage.setItem(key + ".language", String(next.length - 1));
          }}
        />
      )}
    </>
  );
}

function Host({
  id,
  view,
  signal,
  send,
  query,
  detach,
  tell,
}: {
  id: string;
  view: RoomView;
  signal: (s: Signal) => void;
  send: Send;
  query: string;
  detach: () => void;
  tell: (value: string) => void;
}) {
  const [tab, show] = useState("Queue");
  const [repeat, loop] = useState(false);
  const [entry, edit] = useState("");
  const [appearance, bright] = useState(false);
  const [readyAfter] = useState(view.revision);
  const track = view.tracks.find((t) => t.id === view.active)!;
  const requested =
    query
      .match(/https:\/\/(?:www\.|m\.)?(?:youtu\.be|youtube\.com)\/[^\s)]+/g)
      ?.filter(youtubeId) ?? [];
  const waiting = view.requests.filter((r) => r.status === "waiting").length;
  useEffect(() => {
    const timer = setTimeout(() => {
      if (/cooldown|request rule/i.test(query)) show("Requests");
      if (
        /subtitle|caption|transcript|chapter|lecture|course|timeline|interesting sections|highlight/i.test(
          query,
        )
      )
        show("Captions");
      if (
        /dual.video|side.by.side|compare.*video|video comparison/i.test(query)
      )
        show("Compare");
      if (/sunlight|one.hand|high.contrast/i.test(query)) bright(true);
    }, 0);
    return () => clearTimeout(timer);
  }, [query]);
  async function addFiles(files: FileList) {
    const tracks: Track[] = [];
    try {
      if (files.length > 50) throw Error("Add up to 50 files at once.");
      for (const file of Array.from(files)) {
        if (!file.type.match(/^(audio|video)\//))
          throw Error("Choose audio or video files.");
        const track = {
          id: newId(),
          title: file.name.slice(0, 160),
          video: file.type.startsWith("video/"),
        };
        await localMedia(track.id, file);
        tracks.push(track);
      }
      if (tracks.length && (await send("add", { tracks }))) {
        tell("Stored on this device. Only titles appear on guest forms.");
        await send("select", { track: tracks[0].id, revision: view.revision });
      }
    } catch (e) {
      tell(failure(e));
    }
  }
  async function addVideo(urls: string[]) {
    const tracks: Track[] = [];
    for (const url of urls) {
      const youtube = youtubeId(url);
      if (!youtube) {
        tell("Use an HTTPS YouTube video link.");
        return;
      }
      tracks.push({ id: newId(), title: "YouTube · " + youtube, youtube });
    }
    if (await send("add", { tracks })) {
      edit("");
      await send("select", { track: tracks[0].id, revision: view.revision });
    }
  }
  const jump = (action: string, track?: string) => {
    void send(
      action,
      track ? { revision: view.revision, track } : { revision: view.revision },
    );
  };
  return (
    <div
      className={[
        appearance ? css.bright : "",
        tab === "Compare" ? css.comparing : "",
      ].join(" ")}
    >
      <Player
        key={view.revision}
        id={id}
        track={track}
        signal={signal}
        jump={jump}
        auto={view.revision !== readyAfter}
        detach={detach}
        study={/chapter|lecture|course|timeline|interesting sections|highlight/i.test(
          query,
        )}
        captions={tab === "Captions"}
        repeat={repeat}
        toggle={() => loop((v) => !v)}
      />
      {process.env.NEXT_PUBLIC_OMNI_HOSTED === "yes" && tab === "Share" && (
        <small>
          Shared rooms expire after six hours of host inactivity or a server
          restart. Media files stay on this device.
        </small>
      )}
      <div className={css.tabs}>
        {[
          [ListMusic, "Queue"],
          [FileAudio, "Requests"],
          [Subtitles, "Captions"],
          [Columns2, "Compare"],
          [Share2, "Share"],
        ].map(([Icon, name]) => (
          <button
            type="button"
            key={String(name)}
            aria-pressed={tab === name}
            onClick={() => show(String(name))}
          >
            <Icon size={15} aria-hidden />
            {String(name)}
            {name === "Requests" && waiting > 0 ? (
              <>
                {" "}
                <span
                  className={css.badge}
                  style={{
                    fontSize: 11,
                    padding: "0 6px",
                    borderRadius: 999,
                    background: "var(--accent)",
                    color: "var(--on-action)",
                    fontWeight: 650,
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {waiting}
                </span>
              </>
            ) : null}
          </button>
        ))}
      </div>
      {tab === "Compare" && <CompareVideo id={id} />}
      {tab === "Queue" && (
        <>
          <div className={css.line}>
            <label className={css.import}>
              <FileAudio size={15} aria-hidden /> Import files
              <input
                type="file"
                multiple
                accept="audio/*,video/*"
                aria-label="Import files"
                onChange={(e) => {
                  if (e.target.files) void addFiles(e.target.files);
                }}
              />
            </label>
            <form
              className={css.add}
              onSubmit={(e) => {
                e.preventDefault();
                void addVideo([entry]);
              }}
            >
              <input
                type="url"
                aria-label="YouTube URL"
                placeholder="YouTube link"
                required
                value={entry}
                onChange={(e) => edit(e.target.value)}
              />
              <button type="submit" aria-label="Add video">
                <Link2 size={15} aria-hidden /> Add
              </button>
            </form>
          </div>
          {!!requested.length && (
            <button type="button" onClick={() => addVideo(requested)}>
              Play {requested.length} linked video
              {requested.length === 1 ? "" : "s"} on YouTube
            </button>
          )}
          <small style={{ fontSize: 11.5, opacity: 0.85 }}>
            Files stay here. Track titles appear on guest forms.
          </small>
          {!!view.queue.length && (
            <div
              style={{
                fontSize: 12.5,
                padding: "6px 10px",
                borderRadius: 9,
                border:
                  "1px solid color-mix(in srgb, var(--accent) 32%, var(--line))",
                background: "color-mix(in srgb, var(--accent) 8%, var(--soft))",
                margin: "4px 0 8px",
              }}
            >
              Approved next ({view.queue.length}) ·{" "}
              {view.queue
                .map((id) => view.tracks.find((t) => t.id === id)?.title)
                .join(" → ")}
            </div>
          )}
          {view.tracks.map((t, i) => {
            const active = t.id === track.id;
            return (
              <div
                className={css.track}
                key={t.id}
                aria-current={active}
                style={{
                  border: active
                    ? "1px solid color-mix(in srgb, var(--accent) 45%, var(--line))"
                    : "1px solid transparent",
                  background: active
                    ? "color-mix(in srgb, var(--accent) 10%, var(--soft))"
                    : undefined,
                }}
              >
                <button
                  type="button"
                  className={css.fill}
                  onClick={() => jump("select", t.id)}
                >
                  <time>{String(i + 1).padStart(2, "0")}</time>
                  <span style={{ flex: 1, minWidth: 0 }}>{t.title}</span>
                  {active && (
                    <AudioLines
                      size={13}
                      aria-hidden
                      style={{ color: "var(--accent)", flexShrink: 0 }}
                    />
                  )}
                </button>
                <Tip content="Move up">
                  <button
                    type="button"
                    aria-label={"Move " + t.title + " up"}
                    disabled={!i}
                    onClick={() => send("move", { track: t.id, direction: -1 })}
                  >
                    <ArrowUp size={14} aria-hidden />
                  </button>
                </Tip>
                <Tip content="Move down">
                  <button
                    type="button"
                    aria-label={"Move " + t.title + " down"}
                    disabled={i === view.tracks.length - 1}
                    onClick={() => send("move", { track: t.id, direction: 1 })}
                  >
                    <ArrowDown size={14} aria-hidden />
                  </button>
                </Tip>
              </div>
            );
          })}
          <button
            type="button"
            aria-pressed={appearance}
            onClick={() => bright((v) => !v)}
          >
            Large controls
          </button>
        </>
      )}
      {tab === "Requests" && (
        <Requests key={query} view={view} send={send} query={query} />
      )}
      {tab === "Share" && (
        <>
          <small>
            Anyone with a link can use it until revoked. Audio stays on the
            host.
          </small>
          {(["guest", "remote", "audience"] as const).map((scope) => (
            <LinkCard
              key={scope}
              scope={scope}
              url={
                view[scope]
                  ? location.origin + "/room#" + id + "." + view[scope]
                  : ""
              }
              send={send}
            />
          ))}
        </>
      )}
    </div>
  );
}

export default function Room({
  id,
  remote,
  detach,
  query,
  invitation,
}: RoomProps) {
  const { view, send, problem, notice, tell, signal, retry } = useRoom(
    id,
    remote,
    invitation,
  );
  return (
    <div className={css.room}>
      {problem && (
        <div role="alert" className={css.line}>
          <span className={css.fill}>{problem}</span>
          <button type="button" onClick={retry}>
            Retry
          </button>
        </div>
      )}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className={css.line}
          style={{
            padding: "6px 10px",
            borderRadius: 10,
            border: "1px solid var(--line)",
            background: "var(--soft)",
          }}
        >
          <span className={css.fill}>{notice}</span>
          <button type="button" aria-label="Dismiss" onClick={() => tell("")}>
            <X size={14} aria-hidden />
          </button>
        </div>
      )}
      {!view &&
        !problem &&
        (BITS ? (
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              padding: "28px 12px",
            }}
          >
            <LatticeLoader
              label="Connecting to room"
              pattern="orbit"
              grid={3}
              cellSize={5}
              fontSize={13.5}
              color="var(--accent)"
              showTimer
            />
          </div>
        ) : (
          <p role="status">Connecting to room…</p>
        ))}
      {view &&
        (view.role === "host" ? (
          <Host
            id={id}
            view={view}
            signal={signal}
            send={send}
            query={query}
            detach={detach}
            tell={tell}
          />
        ) : (
          <PublicRoom view={view} send={send} />
        ))}
    </div>
  );
}
