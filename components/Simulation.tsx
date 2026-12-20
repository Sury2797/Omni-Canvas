"use client";
import {useAir} from "./Air";
import { ExternalLink, Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Euler, Vector3 } from "three";
import { altitude, fallTime, planets } from "../lib/physics";
import type { Host } from "./Tools";

const tau = Math.PI * 2;

export default function Simulation({ item, patch }: Host) {
  const colors=useAir();
  const d = item.data,
    canvas = useRef<HTMLCanvasElement>(null);
  const gravity = Boolean(d.gravity ?? /gravity|fall/i.test(String(d.query)));
  const [play, set] = useState(false),
    elapsed = useRef(Number(d.elapsed || 0));
  const index = Number(d.index ?? 3),
    planet = planets[index];
  const height = Number(d.height ?? 20),
    velocity = Number(d.velocity ?? 0),
    g = Number(d.g ?? planet[2]);
  const period = fallTime(height, g, velocity),
    earth = fallTime(height, 9.8, velocity);
  const speed = Number(d.speed ?? 36),
    tilt = Number(d.tilt ?? 59);
  const [reset, redraw] = useState(0);

  function restart() {
    elapsed.current = 0;
    set(false);
    redraw((n) => n + 1);
    patch({ elapsed: 0 });
  }

  useEffect(() => {
    const el = canvas.current!,
      c = el.getContext("2d")!;
    let frame = 0,
      last = 0;
    function circle(x: number, y: number, r: number, color: string) {
      const gradient = c.createRadialGradient(
        x - r * 0.34,
        y - r * 0.34,
        0,
        x,
        y,
        r,
      );
      gradient.addColorStop(0, "#fff");
      gradient.addColorStop(0.38, color);
      gradient.addColorStop(1, "#131c30");
      c.fillStyle = gradient;
      c.beginPath();
      c.arc(x, y, r, 0, tau);
      c.fill();
    }
    function draw(now: number) {
      if (play && el.getClientRects().length && !document.hidden && last)
        elapsed.current +=
          Math.min(0.1, (now - last) / 1000) * (gravity ? 1 : speed);
      last = now;
      c.setTransform(2, 0, 0, 2, 0, 0);
      c.fillStyle = colors.base;
      c.fillRect(0, 0, 560, 332);
      c.font = "13px system-ui";
      c.fillStyle = colors.muted;
      c.textAlign = "left";
      if (gravity) {
        const t = Math.min(elapsed.current, Math.max(period, earth));
        c.fillText("t = " + t.toFixed(2) + " s", 18, 24);
        const scale =
          226 / (height + Math.max(0, velocity) ** 2 / (2 * Math.min(g, 9.8)));
        for (const [x, acceleration, name, color] of [
          [150, 9.8, "Earth", colors.success],
          [410, g, g === planet[2] ? planet[0] : "Custom", colors.link],
        ] as const) {
          const y = 280 - altitude(height, acceleration, velocity, t) * scale;
          c.fillStyle = colors.controlEdge;
          c.fillRect(x - 76, 294, 152, 1);
          for (let i = 0; i < t; i += 0.14) {
            c.fillStyle = color;
            c.fillRect(
              x - 1,
              280 - altitude(height, acceleration, velocity, i) * scale,
              2,
              2,
            );
          }
          circle(x, y, 14, color);
          c.textAlign = "center";
          c.fillStyle = color;
          c.fillText(name + " · " + acceleration + " m/s²", x, 318);
        }
        if (elapsed.current >= Math.max(period, earth)) {
          if (play) set(false);
          return;
        }
      } else {
        c.fillText("Day " + Math.floor(elapsed.current), 15, 24);
        const rotation = new Euler((tilt * Math.PI) / 180, 0, 0);
        const dots: {
          name: string;
          x: number;
          y: number;
          z: number;
          color: string;
          r: number;
          i: number;
        }[] = planets.map(([name, years, , color, r], i) => {
          const radius = 31 + 30 * i,
            phase = i * 2.39 + (elapsed.current / 365.25 / years) * tau;
          const v = new Vector3(
            Math.cos(phase) * radius,
            0,
            Math.sin(phase) * radius * 0.55,
          ).applyEuler(rotation);
          c.beginPath();
          c.ellipse(
            280,
            166,
            radius,
            radius * 0.55 * Math.sin(rotation.x),
            0,
            0,
            tau,
          );
          c.strokeStyle = i === index ? color : colors.hairline;
          c.lineWidth = i === index ? 1.5 : 1;
          c.stroke();
          return { name, x: 280 + v.x, y: 166 + v.y, z: v.z, color, r, i };
        });
        dots.push({
          name: "Sun",
          x: 280,
          y: 166,
          z: 0,
          color: "#ffbf55",
          r: 17,
          i: -1,
        });
        for (const { x, y, r, color, i, name } of dots.sort(
          (a, b) => a.z - b.z,
        )) {
          if (i === 5) {
            c.beginPath();
            c.ellipse(x, y, 18, 4, -0.4, 0, tau);
            c.strokeStyle = color;
            c.stroke();
          }
          circle(x, y, r, color);
          if (i === index) {
            c.fillStyle = colors.ink;
            c.textAlign = "center";
            c.fillText(
              name,
              Math.min(524, Math.max(x, 36)),
              Math.max(16, y - r - 7),
            );
          }
        }
      }
      if (play) frame = requestAnimationFrame(draw);
    }
    draw(performance.now());
    return () => cancelAnimationFrame(frame);
  }, [
    colors,
    earth,
    period,
    gravity,
    g,
    height,
    index,
    planet,
    play,
    reset,
    speed,
    tilt,
    velocity,
  ]);

  const slider = (
    name: string,
    key: string,
    value: number,
    min: number,
    max: number,
    step = 1,
  ) => (
    <label style={{ display: "grid", gap: 4 }}>
      <span
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
          gap: 8,
          fontSize: 12.5,
        }}
      >
        <span>{name}</span>
        <span
          style={{
            fontVariantNumeric: "tabular-nums",
            fontFamily: "var(--font-mono, 'Geist Mono Variable', monospace)",
            color: "var(--muted)",
            fontSize: 12,
          }}
        >
          {value}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => {
          if (gravity) elapsed.current = 0;
          patch({ [key]: +e.target.value, elapsed: elapsed.current });
        }}
      />
    </label>
  );

  return (
    <div className="doc">
      <div className="row wrap between" style={{ gap: 8 }}>
        <div
          role="group"
          aria-label="Simulation mode"
          style={{
            display: "inline-flex",
            gap: 2,
            padding: 3,
            borderRadius: 10,
            border: "1px solid var(--line)",
            background: "var(--soft)",
          }}
        >
          {["Orbits", "Free fall"].map((v, i) => {
            const active = gravity === !!i;
            return (
              <button
                type="button"
                className="ghost"
                key={v}
                aria-pressed={active}
                style={{
                  borderRadius: 7,
                  padding: "4px 12px",
                  minHeight: 30,
                  background: active ? "var(--surface)" : "transparent",
                  color: active ? "var(--accent)" : "var(--muted)",
                  borderColor: active ? "var(--line)" : "transparent",
                  fontWeight: active ? 600 : 450,
                }}
                onClick={() => {
                  restart();
                  patch({ gravity: !!i });
                }}
              >
                {v}
              </button>
            );
          })}
        </div>

        <select
          aria-label="Planet"
          value={index}
          onChange={(e) => {
            restart();
            patch({ index: +e.target.value, g: undefined });
          }}
        >
          {planets.map(([name], i) => (
            <option key={name} value={i}>
              {name}
            </option>
          ))}
        </select>
      </div>

      <div
        style={{
          borderRadius: 12,
          overflow: "hidden",
          border: "1px solid var(--line)",
          background: colors.base,
          boxShadow: "inset 0 1px rgb(255 255 255 / 4%)",
        }}
      >
        <canvas
          ref={canvas}
          width={1120}
          height={664}
          style={{ width: "100%", display: "block" }}
          aria-label={
            gravity
              ? "Free fall relative to Earth"
              : "Selected orbit of " + planet[0]
          }
        />
      </div>

      <div className="row wrap between" style={{ gap: 8 }}>
        <div className="row wrap" style={{ gap: 6 }}>
          <button
            type="button"
            className="primary"
            onClick={() => {
              if (!play && gravity && elapsed.current >= Math.max(period, earth))
                elapsed.current = 0;
              patch({ elapsed: elapsed.current });
              set(!play);
            }}
          >
            {play ? (
              <Pause size={14} aria-hidden />
            ) : (
              <Play size={14} aria-hidden />
            )}
            {play ? "Pause" : "Play"}
          </button>
          <button type="button" onClick={restart}>
            <RotateCcw size={13} aria-hidden />
            Reset
          </button>
        </div>

        <span
          className="status-chip"
          data-tone="accent"
          aria-live="polite"
          style={{ fontVariantNumeric: "tabular-nums" }}
        >
          {gravity
            ? "Landing · " +
              period.toFixed(2) +
              " s vs " +
              earth.toFixed(2) +
              " s on Earth"
            : planet[0] + " · " + planet[1] + " Earth years"}
        </span>
      </div>

      <div
        style={{
          display: "grid",
          gap: 10,
          padding: 12,
          borderRadius: 12,
          border: "1px solid var(--line)",
          background: "color-mix(in srgb, var(--soft) 50%, var(--surface))",
        }}
      >
        {gravity ? (
          <>
            {slider("Release height (m)", "height", height, 1, 100, 0.1)}
            {slider(
              "Initial upward velocity (m/s)",
              "velocity",
              velocity,
              -10,
              10,
            )}
            {slider("Acceleration (m/s²)", "g", g, 1, 30, 0.01)}
            <small style={{ color: "var(--muted)", margin: 0 }}>
              Constant gravity without air resistance. Height = h + vt − gt²/2.
            </small>
          </>
        ) : (
          <>
            {slider("Days per second", "speed", speed, 1, 365)}
            {slider("Inclination (degrees)", "tilt", tilt, 10, 90)}
            <small style={{ color: "var(--muted)", margin: 0 }}>
              Illustrative circular orbits with compressed sizes and distances.
              Select a planet to label its path.
            </small>
          </>
        )}
      </div>

      <a
        target="_blank"
        rel="noreferrer"
        href="https://ssd.jpl.nasa.gov/planets/phys_par.html"
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 5,
          fontSize: 12.5,
          color: "var(--accent)",
          width: "fit-content",
        }}
      >
        JPL planetary parameters
        <ExternalLink size={12} aria-hidden />
      </a>
    </div>
  );
}
