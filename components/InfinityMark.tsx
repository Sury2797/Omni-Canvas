import React, { useId } from "react";
import { air } from "../lib/air";

export type Phase =
  "idle" | "processing" | "streaming" | "complete" | "interrupted" | "failed";
const loop =
  "M50 28 C40 17 31 7 21 7 C1 7 1 49 21 49 C41 49 59 7 79 7 C99 7 99 49 79 49 C69 49 60 39 50 28Z";
export function InfinityMark({
  phase,
  small = false,
  mono = false,
}: {
  phase?: Phase;
  small?: boolean;
  mono?: boolean;
}) {
  const id = "air" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const width = small ? 14 : 12;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={phase ? "air-orbit" : "air-mark"}
      data-phase={phase}
      viewBox="-2 -2 104 60"
      fill="none"
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <defs>
        <linearGradient id={id} x1="0" y1=".85" x2="1" y2=".15">
          <stop stopColor="#1733D9" />
          <stop offset=".26" stopColor="#196BFF" />
          <stop offset=".49" stopColor={air().spark} />
          <stop offset=".71" stopColor="#284EFF" />
          <stop offset="1" stopColor="#1934DF" />
        </linearGradient>
        <linearGradient id={id + "turn"} x1="0" x2="1">
          <stop stopColor="#196BFF" />
          <stop offset=".46" stopColor="#499CFF" />
          <stop offset="1" stopColor="#2651F8" />
        </linearGradient>
        <mask
          id={id + "gap"}
          maskUnits="userSpaceOnUse"
          x="-2"
          y="-2"
          width="104"
          height="60"
        >
          <rect x="-2" y="-2" width="104" height="60" fill="white" />
          <path
            d="M38 15 L62 41"
            stroke="black"
            strokeWidth={width + (small ? 6 : 4)}
          />
        </mask>
      </defs>
      <path
        d={loop}
        stroke={mono ? "currentColor" : "url(#" + id + ")"}
        mask={"url(#" + id + "gap)"}
      />
      <path
        d="M21 7 C31 7 40 17 50 28 C60 39 69 49 79 49"
        stroke={mono ? "currentColor" : "url(#" + id + "turn)"}
      />
      {phase && (
        <path
          className="air-glint"
          pathLength="100"
          d={loop}
          stroke="white"
          strokeWidth="3"
          strokeDasharray="8 92"
        />
      )}
    </svg>
  );
}
