import type { Block } from "../lib/program";
import ui from "./Form.module.css";
type Props = Extract<Block, { type: "Chart" }>["props"] & {
  numbers?: Record<string, number>;
  labels?: Record<string, string>;
};
const format = new Intl.NumberFormat(undefined, {
  maximumSignificantDigits: 6,
});
export function SeriesChart({
  label,
  references,
  kind,
  numbers = {},
  labels = {},
}: Props) {
  const ids = references.split("|");
  const values = ids.map((id) => numbers[id]);
  const scale = Math.max(...values.map(Math.abs)) || 1;
  const normalized = values.map((v) => v / scale);
  const sum = normalized.reduce((a, b) => a + b, 0);
  const lo = Math.min(0, ...normalized),
    hi = Math.max(0, ...normalized);
  const y = (v: number) => 100 - (90 * (v - lo)) / (hi - lo || 1);
  const x = (i: number) => ((i + 0.5) * 300) / ids.length;
  const color = (i: number) =>
    "color-mix(in srgb,var(--accent) " +
    (100 - (75 * i) / (ids.length - 1)) +
    "%,var(--ink))";
  const hint = !values.every(Number.isFinite)
    ? "Enter all values to draw the chart."
    : kind === "donut" && (sum <= 0 || values.some((v) => v < 0))
      ? "Use nonnegative parts with a positive total."
      : "";
  return (
    <figure className={ui.chart} data-series={kind}>
      <figcaption>{label}</figcaption>
      {hint ? (
        <p>{hint}</p>
      ) : (
        <svg
          aria-hidden="true"
          viewBox="0 0 300 116"
          width="100%"
          style={{ display: "block", maxHeight: "12rem" }}
        >
          {kind === "donut" ? (
            normalized.map((v, i) => (
              <circle
                key={ids[i]}
                cx="150"
                cy="58"
                r="42"
                pathLength="100"
                transform="rotate(-90 150 58)"
                fill="none"
                stroke={color(i)}
                strokeWidth="23"
                strokeDasharray={(100 * v) / sum + " 100"}
                strokeDashoffset={
                  (-100 * normalized.slice(0, i).reduce((a, b) => a + b, 0)) /
                  sum
                }
              />
            ))
          ) : (
            <>
              <path d={"M0 " + y(0) + "h300"} stroke="var(--line-strong)" />
              {kind === "line" && (
                <polyline
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="2"
                  points={normalized.map((v, i) => x(i) + "," + y(v)).join(" ")}
                />
              )}
              {normalized.map((v, i) =>
                kind === "line" ? (
                  <circle
                    key={ids[i]}
                    fill="var(--accent)"
                    cx={x(i)}
                    cy={y(v)}
                    r="3.5"
                  />
                ) : (
                  <rect
                    key={ids[i]}
                    x={x(i) - 75 / ids.length}
                    y={Math.min(y(v), y(0))}
                    width={150 / ids.length}
                    height={Math.abs(y(v) - y(0))}
                    rx="2"
                    fill={color(i)}
                  />
                ),
              )}
            </>
          )}
        </svg>
      )}
      {ids.map((id, i) => (
        <div key={id} className="row between">
          <span style={{ overflowWrap: "anywhere" }}>
            <span
              aria-hidden="true"
              style={{ color: kind === "line" ? "var(--accent)" : color(i) }}
            >
              ●{" "}
            </span>
            {labels[id] ?? id}
          </span>
          <strong>
            {Number.isFinite(values[i]) ? format.format(values[i]) : "—"}
            {!hint && kind === "donut"
              ? " · " + format.format((100 * normalized[i]) / sum) + "%"
              : ""}
          </strong>
        </div>
      ))}
    </figure>
  );
}
