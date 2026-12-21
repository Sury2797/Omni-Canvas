"use client";
import { useEffect, useRef, useState } from "react";
import { exportCaptions, type Transcript } from "../lib/roomMedia";
import { normalizeSpeech } from "../lib/speech";
import styles from "./PublicLookup.module.css";

type Props = {
  label: string;
  compose?: (context: string) => string;
  saveNote?: (body: string, title: string) => void;
  track?: () => Promise<Blob | undefined>;
  saveTrack?: (result: Transcript) => Promise<void>;
};
async function samples(blob: Blob, signal: AbortSignal) {
  if (!blob.size || blob.size > 100_000_000)
    throw Error("Choose a non-empty clip up to 100 MB.");
  const context = new OfflineAudioContext(1, 1, 16000);
  const data = await blob.arrayBuffer();
  signal.throwIfAborted();
  const audio = await context.decodeAudioData(data).catch(() => {
    throw Error("No readable audio. Try MP4 with AAC, WebM, WAV or MP3.");
  });
  if (audio.duration > 900) throw Error("Choose up to 15 minutes of audio.");
  signal.throwIfAborted();
  const mono = new Float32Array(audio.length);
  for (let i = 0; i < audio.numberOfChannels; i++) {
    const channel = audio.getChannelData(i);
    for (let j = 0; j < mono.length; j++)
      mono[j] += channel[j] / audio.numberOfChannels;
  }
  if (!mono.some((v) => Math.abs(v) > 0.001))
    throw Error("The audio appears silent. Choose a clip with speech.");
  return mono;
}

function recognize(
  data: Float32Array<ArrayBuffer>,
  language: string,
  signal: AbortSignal,
  report: (s: string) => void,
) {
  return new Promise<Transcript["cues"]>((resolve, reject) => {
    const worker = new Worker("/transcribe.mjs", { type: "module" });
    const duration = data.length / 16000;
    const close = () => {
      worker.terminate();
      signal.removeEventListener("abort", abort);
    };
    const abort = () => {
      close();
      reject(signal.reason);
    };
    signal.addEventListener("abort", abort, { once: true });
    worker.onerror = () => {
      close();
      reject(Error("Couldn’t start the speech model. Reload and retry."));
    };
    worker.onmessage = ({ data: message }) => {
      if (message.status) {
        report(message.status);
        return;
      }
      close();
      if (message.error) return reject(Error(message.error));
      try {
        resolve(normalizeSpeech(message.chunks, duration));
      } catch (err) {
        reject(err);
      }
    };
    worker.postMessage({ samples: data, language }, [data.buffer]);
  });
}
export default function Transcriber({
  label,
  compose,
  saveNote,
  track,
  saveTrack,
}: Props) {
  const [language, setLanguage] = useState("en");
  const [speech, setSpeech] = useState<Transcript>();
  const [status, report] = useState("");
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(false);
  const [media, play] = useState("");
  const [term, search] = useState("");
  const player = useRef<HTMLVideoElement>(null);
  const job = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      job.current?.abort();
      job.current = null;
    },
    [],
  );
  useEffect(
    () => () => {
      if (media) URL.revokeObjectURL(media);
    },
    [media],
  );
  async function start(file?: File) {
    if (job.current) return;
    const ctrl = (job.current = new AbortController());
    const signal = AbortSignal.any([ctrl.signal, AbortSignal.timeout(600000)]);
    fail("");
    report("Reading audio…");
    setBusy(true);
    try {
      const source = file || (await track?.());
      if (!source) throw Error("Choose a local file first.");
      const data = await samples(source, signal);
      signal.throwIfAborted();
      report("Loading Whisper on this device…");
      const cues = await recognize(data, language, signal, report);
      signal.throwIfAborted();
      const result = {
        name: file?.name || "Automatic captions",
        language,
        cues,
      };
      if (saveTrack) await saveTrack(result);
      if (job.current !== ctrl) return;
      setSpeech(result);
      search("");
      if (file) play(URL.createObjectURL(file));
      report("Automatic transcript · Check the wording and timing.");
    } catch (e) {
      if (job.current === ctrl) {
        report(ctrl.signal.aborted ? "Stopped." : "");
        if (!ctrl.signal.aborted)
          fail(
            signal.aborted
              ? "Timed out. Try a shorter clip."
              : e instanceof Error
                ? e.message
                : "Couldn’t read this recording.",
          );
      }
    } finally {
      if (job.current === ctrl) {
        setBusy(false);
        job.current = null;
      }
    }
  }
  const cues =
    speech?.cues.filter((c) =>
      c.text.toLowerCase().includes(term.trim().toLowerCase()),
    ) || [];
  const text = cues.map((c) => c.text).join(" ");
  function download(format: "srt" | "vtt") {
    if (!speech) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([exportCaptions(speech.cues, format)], { type: "text/plain" }),
    );
    a.download = "captions." + format;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  return (
    <section className={styles.lookup} aria-label={label}>
      <details open={!speech || busy || !!error || !!track}>
        <summary
          style={{
            cursor: "pointer",
            fontWeight: 550,
            overflowWrap: "anywhere",
          }}
        >
          {speech && !track
            ? "Change recording · " + speech.name
            : label === "Transcribe a recording"
              ? "Recording and language"
              : label}
        </summary>
        <div className={styles.lookup}>
          <small>
            On-device Whisper · Up to 15 minutes or 100 MB. The first run
            downloads a speech model from Hugging Face. Audio stays here.
          </small>
          <label>
            Spoken language
            <select
              disabled={busy}
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
            >
              {Object.entries({
                en: "English",
                ar: "Arabic",
                bn: "Bengali",
                zh: "Chinese",
                nl: "Dutch",
                fr: "French",
                de: "German",
                hi: "Hindi",
                id: "Indonesian",
                it: "Italian",
                ja: "Japanese",
                ko: "Korean",
                ml: "Malayalam",
                mr: "Marathi",
                pt: "Portuguese",
                ru: "Russian",
                es: "Spanish",
                ta: "Tamil",
                te: "Telugu",
                tr: "Turkish",
                ur: "Urdu",
              }).map(([code, name]) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          {busy ? (
            <button type="button" onClick={() => job.current?.abort()}>
              Stop transcription
            </button>
          ) : track ? (
            <>
              <small>
                Playback pauses during transcription. Stay on this track with
                Captions open until the transcript is saved.
              </small>
              <button type="button" onClick={() => start()}>
                Transcribe track
              </button>
            </>
          ) : (
            <label>
              Choose audio or video to transcribe
              <input
                className={styles.clip}
                aria-label="Audio or video file"
                type="file"
                accept="video/*,audio/*"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void start(file);
                }}
              />
            </label>
          )}
        </div>
      </details>
      {status && <small role="status">{status}</small>}
      {error && <small role="alert">{error}</small>}
      {speech && !track && (
        <>
          <video
            className={styles.media}
            src={media}
            ref={player}
            controls
            playsInline
            aria-label="Original recording"
          />
          <label>
            Search transcript
            <input
              type="search"
              value={term}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <div className={styles.row}>
            {compose && (
              <button
                type="button"
                disabled={!text}
                onClick={() =>
                  report(
                    compose(
                      "Transcript · " +
                        speech.name.slice(0, 100) +
                        "\n" +
                        text.slice(0, 850),
                    ),
                  )
                }
              >
                Use excerpt in prompt
              </button>
            )}
            {saveNote && (
              <button
                type="button"
                onClick={() =>
                  saveNote(
                    speech.cues.map((c) => c.text).join("\n"),
                    speech.name.slice(0, 70),
                  )
                }
              >
                Save transcript as note
              </button>
            )}
            <button type="button" onClick={() => download("srt")}>
              SRT
            </button>
            <button type="button" onClick={() => download("vtt")}>
              VTT
            </button>
          </div>
          <small>
            {cues.length} {cues.length === 1 ? "passage" : "passages"} · Select
            a time to jump. Save a note or captions before closing.
          </small>
          {cues.map((c, i) => (
            <div key={i}>
              <button
                type="button"
                onClick={() => {
                  if (player.current) player.current.currentTime = c.start;
                }}
              >
                {Math.floor(c.start / 60)}:
                {String(Math.floor(c.start % 60)).padStart(2, "0")}
              </button>{" "}
              {c.text}
            </div>
          ))}
        </>
      )}
    </section>
  );
}
