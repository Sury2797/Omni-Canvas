import { evaluate } from "./local";
import type { PlotSpec } from "./program";

type Point = { x: number; y: number | null };
type Samples = { points: Point[]; error?: string };

export function samplePlot(
  spec: PlotSpec,
  numbers: Record<string, number>,
): Samples {
  const missing = { points: [], error: "Fill in the inputs to see the graph." };
  const start = numbers[spec.start] ?? Number(spec.start);
  const end = numbers[spec.end] ?? Number(spec.end);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return missing;
  const span = end - start;
  if (span <= 0 || !Number.isFinite(span))
    return {
      points: [],
      error: "Choose an upper bound greater than the lower bound.",
    };
  const variables = { ...numbers, x: start };
  const points: Point[] = [];
  // Fixed sample budget independent of the user-supplied range.
  for (let i = 0; i <= 160; i++) {
    variables.x = i === 160 ? end : start + (i / 160) * span;
    try {
      const y = evaluate(spec.expression, variables);
      points.push({ x: variables.x, y: Number.isFinite(y) ? y : null });
    } catch {
      return missing;
    }
  }
  if (points.every((p) => p.y === null))
    return {
      points: [],
      error: "No defined values in this interval. Check the inputs.",
    };
  return { points };
}
