import type { Cue } from "./roomMedia";
export function normalizeSpeech(
  chunks: { text: string; timestamp: [number | null, number | null] }[],
  duration: number,
) {
  const cues: Cue[] = [];
  const ms = (v: number) => Math.round(v * 1000);
  const seconds = (n: number) => n / 1000;
  for (const {
    text,
    timestamp: [from, to],
  } of chunks ?? []) {
    const start = ms(from ?? cues.at(-1)?.end ?? 0);
    const end = ms(Math.min(to ?? duration, duration));
    const line = text.replace(/\s+/g, " ").replaceAll("-->", "→").trim();
    if (line && start >= ms(cues.at(-1)?.start ?? 0) && end > start)
      cues.push({ start: seconds(start), end: seconds(end), text: line });
  }
  if (!cues.length) throw Error("No speech detected. Try a clearer clip.");
  return cues;
}
