import type { Cue } from "./roomMedia";

export function chapters(cues: Cue[], duration: number, topic = "") {
  const result: { first: number; start: number; end: number; text: string }[] =
    [];
  if (!Number.isFinite(duration) || duration <= 0) return result;
  const term = topic.trim().toLowerCase();
  for (const [i, cue] of cues.entries()) {
    if (cue.start >= duration) break;
    if (!cue.text.toLowerCase().includes(term)) continue;
    const last = result.at(-1);
    const end = Math.min(duration, cue.end);
    if (!last || cue.start - last.end >= 8 || cue.start - last.start >= 60) {
      result.push({ first: i, start: cue.start, end, text: cue.text });
    } else {
      last.end = Math.max(last.end, end);
      last.text += " " + cue.text;
    }
  }
  return result;
}
