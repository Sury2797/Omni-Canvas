export type Cue = { start: number; end: number; text: string };
export type Transcript = { name: string; language: string; cues: Cue[] };

function seconds(input: string) {
  const m = input.match(/^(?:(\d{2,3}):)?([0-5]\d):([0-5]\d)[,.](\d{3})$/);
  if (!m) throw Error("Check the caption timestamps.");
  return (
    Number(m[1] || 0) * 3600 +
    Number(m[2]) * 60 +
    Number(m[3]) +
    Number(m[4]) / 1000
  );
}
export function parseCaptions(raw: string): Cue[] {
  const cues: Cue[] = [];
  for (const block of raw
    .trim()
    .replaceAll("\r", "")
    .split(/\n\s*\n/)) {
    if (/^(WEBVTT|NOTE|STYLE|REGION)\b/.test(block)) continue;
    const lines = block.split("\n");
    if (!lines[0].includes("-->")) lines.shift();
    const match = lines.shift()?.match(/^(\S+)\s+-->\s+(\S+)/);
    const text = lines.join("\n").trim();
    if (!match || !text)
      throw Error("Choose a WebVTT or SRT file with timed text.");
    const start = seconds(match[1]),
      end = seconds(match[2]);
    if (start >= end || start < (cues.at(-1)?.start ?? 0))
      throw Error("Check cue order and duration.");
    cues.push({ start, end, text });
  }
  if (!cues.length) throw Error("No timed text found.");
  return cues;
}
export function exportCaptions(cues: Cue[], format: "srt" | "vtt") {
  function time(s: number) {
    const ms = Math.round(s * 1000);
    return (
      [
        Math.floor(ms / 3600000),
        Math.floor(ms / 60000) % 60,
        Math.floor(ms / 1000) % 60,
      ]
        .map((v) => String(v).padStart(2, "0"))
        .join(":") +
      (format === "srt" ? "," : ".") +
      String(ms % 1000).padStart(3, "0")
    );
  }
  return (
    (format === "vtt" ? "WEBVTT\n\n" : "") +
    cues
      .map(
        ({ start, end, text }, i) =>
          (format === "srt" ? i + 1 + "\n" : "") +
          time(start) +
          " --> " +
          time(end) +
          "\n" +
          text +
          "\n",
      )
      .join("\n")
  );
}

export function youtubeId(raw: string) {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return null;
    const host = url.hostname.replace(/^(www|m)\./, "");
    const id =
      host === "youtu.be"
        ? url.pathname.slice(1)
        : host === "youtube.com"
          ? url.pathname === "/watch"
            ? url.searchParams.get("v")
            : url.pathname.match(/^\/(?:embed|shorts)\/([^/]+)/)?.[1]
          : null;
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

// Original eight-bar sketches. Render once per source change into a mono PCM file.
export function sampleTrack(index: number) {
  const tempo = [94, 111, 80][index],
    rate = 22050,
    beat = 60 / tempo;
  const roots = [
    [0, 5, 9, 7, 0, 5, 2, 7],
    [2, 9, 4, 7, 2, 0, 4, 9],
    [9, 4, 5, 0, 2, 9, 7, 4],
  ][index];
  const melody = [
    [0, 7, 12, 14, 16, 7, 12, 7],
    [12, 7, 0, 7, 14, 12, 7, 19],
    [19, 16, 7, 12, 0, 7, 12, 16],
  ][index];
  const length = Math.ceil(beat * 32 * rate);
  const bytes = new ArrayBuffer(44 + length * 2);
  const header = new DataView(bytes);
  const write = (offset: number, s: string) =>
    new Uint8Array(bytes, offset, s.length).set(new TextEncoder().encode(s));
  write(0, "RIFF");
  header.setUint32(4, 36 + length * 2, true);
  write(8, "WAVEfmt ");
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, 1, true);
  header.setUint32(24, rate, true);
  header.setUint32(28, rate * 2, true);
  header.setUint16(32, 2, true);
  header.setUint16(34, 16, true);
  write(36, "data");
  header.setUint32(40, length * 2, true);
  const samples = new Int16Array(bytes, 44);
  const tau = Math.PI * 2;
  function strike(
    at: number,
    note: number,
    duration: number,
    level: number,
    harmonic: number,
  ) {
    const freq = 110 * 2 ** (note / 12);
    const first = Math.round(at * beat * rate);
    const count = Math.min(Math.round(duration * rate * beat), length - first);
    for (let i = 0; i < count; i++) {
      const t = i / rate,
        phase = freq * t * tau;
      const env =
        Math.min(1, t * 110) *
        Math.exp((-4 * i) / count) *
        Math.min(1, (count - i) / 500);
      samples[first + i] +=
        level * env * (Math.sin(phase) + harmonic * Math.sin(phase * 2.002));
    }
  }
  roots.forEach((root, bar) => {
    for (let j = 0; j < 8; j++) {
      const at = 4 * bar + j / 2;
      if (j % 4 === 0) strike(at, root - 12, 1.97, 8200, 0.45);
      if (j % 4 === 2) strike(at, root, 1.5, 3000, 0.3);
      const degree = melody[(j + bar) % 8];
      const minor = [2, 4, 9].includes(root) && degree === 16;
      if (j !== 5 || bar % 2)
        strike(at, root + degree + 12 - Number(minor), 1.5, 5000, 0.17);
    }
  });
  return new Blob([bytes], { type: "audio/wav" });
}

// Keep media bytes and captions on this device.
import { get, set } from "idb-keyval";
export async function localMedia<T>(
  key: string,
  value?: T,
): Promise<T | undefined> {
  const storageKey = "omni:room:" + key;
  if (value === undefined) return get<T>(storageKey);
  await set(storageKey, value);
  return value;
}
