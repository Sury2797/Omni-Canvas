"use client";
import { useMemo, useState } from "react";
import { samplePlot } from "../lib/plot";
import type { PlotSpec } from "../lib/program";
import ui from "./Form.module.css";

const fmt = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 7 });
const format = (n: number) =>
  Math.abs(n) > 1e9 || (n !== 0 && Math.abs(n) < 1e-5)
    ? n.toExponential(3)
    : fmt.format(n);

export function FunctionPlot({
  spec,
  numbers,
}: {
  spec: PlotSpec;
  numbers: Record<string, number>;
}) {
  const [probe, setProbe] = useState(80);
  const { points, error } = useMemo(
    () => samplePlot(spec, numbers),
    [spec, numbers],
  );
  if (error)
    return (
      <figure className={ui.chart}>
        <figcaption>{spec.label}</figcaption>
        <small>{error}</small>
      </figure>
    );
  const values = points.flatMap((p) => (p.y === null ? [] : [p.y]));
  const lo = Math.min(...values),
    hi = Math.max(...values);
  const scale = Math.max(Math.abs(lo), Math.abs(hi)) || 1;
  const y = (n: number) =>
    hi === lo
      ? 67
      : 124 - 114 * ((n / scale - lo / scale) / (hi / scale - lo / scale));
  const last = points.length - 1;
  const x = (i: number) => 90 + (262 * i) / last;
  const point = points[probe];
  const label = point.y === null ? "Undefined" : format(point.y);
  const line = points
    .map((p, i) =>
      p.y === null
        ? ""
        : (points[i - 1]?.y == null ? "M" : "L") + x(i) + "," + y(p.y),
    )
    .join(" ");
  return (
    <figure className={ui.chart}>
      <figcaption className="row between">
        <span>{spec.label}</span>
        <output>{label}</output>
      </figcaption>
      <div className={ui.plot}>
        <svg viewBox="0 0 360 134" aria-hidden="true">
          <g textAnchor="end" fontSize="12" fill="var(--muted)">
            {[...new Set([hi, hi / 2 + lo / 2, lo])].map((n) => (
              <text key={n} x="82" y={y(n) + 4}>
                {format(n)}
              </text>
            ))}
          </g>
          <path
            d="M90 10H352 M90 67H352 M90 124H352"
            fill="none"
            stroke="var(--line-strong)"
            strokeDasharray="3 4"
          />
          {lo < 0 && hi > 0 && (
            <path d={"M90 " + y(0) + "H352"} stroke="var(--muted)" />
          )}
          <path
            d={line}
            stroke="var(--link)"
            fill="none"
            strokeWidth="2.4"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <path
            d={"M" + x(probe) + " 5V129"}
            stroke="var(--muted)"
            strokeDasharray="2 3"
          />
          {point.y !== null && (
            <circle
              cx={x(probe)}
              cy={y(point.y)}
              r="5"
              fill="var(--link)"
              stroke="var(--soft)"
              strokeWidth="2"
            />
          )}
        </svg>
        <div className="row between">
          <small>{format(points[0].x)}</small>
          <span>
            {spec.axis} · {format(point.x)}
          </span>
          <small>{format(points[last].x)}</small>
        </div>
        <input
          type="range"
          min={0}
          max={last}
          value={probe}
          aria-label={spec.axis}
          aria-valuetext={format(point.x) + ", " + spec.label + " " + label}
          onChange={(e) => setProbe(e.currentTarget.valueAsNumber)}
        />
      </div>
      <small>
        {spec.label} = {spec.expression} · x = {spec.axis}
      </small>
    </figure>
  );
}
