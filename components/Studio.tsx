"use client";
import {useAir} from "./Air";
import { get, set } from "idb-keyval";
import { Download, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { download, uid } from "../lib/workspace";
import StatusMark from "./bits/StatusMark";
import type { Host } from "./Tools";

const BITS = process.env.NEXT_PUBLIC_OMNI_BITS !== "off";
const defaults = {
  exposure: 100,
  contrast: 100,
  saturation: 100,
  midpoint: 128,
  scale: 100,
  size: 112,
  weight: 720,
  y: 58,
};

export default function Studio({ item, patch }: Host) {
  const colors=useAir();
  const d = item.data,
    canvas = useRef<HTMLCanvasElement>(null),
    graph = useRef<HTMLCanvasElement>(null);
  const [source, load] = useState<{ id: string; image: ImageBitmap }>(),
    [status, tell] = useState(""),
    [exportState, setExportState] = useState<
      "pending" | "running" | "done" | "failed"
    >("pending"),
    [compare, view] = useState(false);
  const imageId = String(d.image || ""),
    title = String(d.title ?? ""),
    family = String(d.family || "Geist Variable"),
    width = 1280,
    height = d.square ? 1280 : 720;
  const color = String(d.color || "#ffffff"),
    background = String(d.background || "#1934df");
  const settings = { ...defaults, ...d } as typeof defaults;
  const { exposure, contrast, saturation, midpoint, scale, size, weight, y } =
    settings;
  const ready = !imageId || imageId === source?.id;

  useEffect(() => {
    if (!imageId) return;
    let active = true,
      bitmap: ImageBitmap | undefined;
    get<Blob>(imageId)
      .then(async (file) => {
        if (!file) throw Error();
        bitmap = await createImageBitmap(file);
        if (active) load({ id: imageId, image: bitmap });
        else bitmap.close();
      })
      .catch(() => {
        if (active) {
          setExportState("failed");
          tell(
            "Image unavailable. Reselect your source or remove the image layer.",
          );
        }
      });
    return () => {
      active = false;
      bitmap?.close();
    };
  }, [imageId]);

  useEffect(() => {
    if (!ready) return;
    const ctx = canvas.current!.getContext("2d", { willReadFrequently: true })!,
      hist = graph.current!.getContext("2d")!;
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
    if (imageId && source) {
      const im = source.image,
        ratio =
          Math.max(width / im.width, height / im.height) *
          (compare ? 1 : scale / 100);
      if (!compare)
        ctx.filter =
          "brightness(" +
          exposure +
          "%) contrast(" +
          contrast +
          "%) saturate(" +
          saturation +
          "%)";
      ctx.drawImage(
        im,
        (width - im.width * ratio) / 2,
        (height - im.height * ratio) / 2,
        im.width * ratio,
        im.height * ratio,
      );
      ctx.filter = "none";
      if (!compare && midpoint !== 128) {
        const pixels = ctx.getImageData(0, 0, width, height);
        const lut = Uint8ClampedArray.from({ length: 256 }, (_, n) =>
          n <= 128
            ? (n * midpoint) / 128
            : midpoint + ((n - 128) * (255 - midpoint)) / 127,
        );
        for (let i = 0; i < pixels.data.length; i += 4)
          for (let j = i; j < i + 3; j++) pixels.data[j] = lut[pixels.data[j]];
        ctx.putImageData(pixels, 0, 0);
      }
    }
    if (!compare && title.trim()) {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = color;
      let px = size;
      const words = title.trim().split(/\s+/),
        lines: string[] = [];
      do {
        lines.length = 0;
        ctx.font =
          weight + " " + px + 'px "' + family + '", system-ui, sans-serif';
        let line = "";
        for (const word of words) {
          const plus = (line ? line + " " : "") + word;
          if (line && ctx.measureText(plus).width > width * 0.89) {
            lines.push(line);
            line = word;
          } else line = plus;
        }
        lines.push(line);
        if (lines.length * px * 1.1 < height * 0.9 || px <= 16) break;
        px -= 2;
      } while (px > 0);
      const half = lines.length * px * 0.55,
        mid = Math.min(
          height - half - 16,
          Math.max(half + 16, (height * y) / 100),
        );
      lines.forEach((line, i) =>
        ctx.fillText(
          line,
          width / 2,
          mid + (i - (lines.length - 1) / 2) * px * 1.1,
          width * 0.89,
        ),
      );
    }
    const pixels = ctx.getImageData(0, 0, width, height).data,
      bins = new Uint32Array(128);
    for (let i = 0; i < pixels.length; i += 4)
      bins[
        (pixels[i] * 0.1063 + pixels[i + 1] * 0.3576 + pixels[i + 2] * 0.0361) |
          0
      ]++;
    const peak = Math.max(...bins) || 1;
    hist.clearRect(0, 0, 256, 52);
    hist.fillStyle = colors.link;
    bins.forEach((n, i) =>
      hist.fillRect(i * 2, 52, 2, -52 * Math.sqrt(n / peak)),
    );
  }, [
    colors,
    ready,
    source,
    imageId,
    background,
    color,
    compare,
    width,
    height,
    title,
    family,
    exposure,
    contrast,
    saturation,
    midpoint,
    scale,
    size,
    weight,
    y,
  ]);

  async function save() {
    setExportState("running");
    const file = await new Promise<Blob | null>((resolve) =>
      canvas.current!.toBlob(resolve),
    );
    if (!file) {
      setExportState("failed");
      tell("PNG unavailable.");
      return;
    }
    const check = await createImageBitmap(file);
    if (check.width === width && check.height === height) {
      download("artwork.png", file);
      setExportState("done");
      tell(
        "Verified PNG · " + width + " × " + height + " · download requested.",
      );
    } else {
      setExportState("failed");
      tell("Dimensions did not match.");
    }
    check.close();
  }

  const adjust = (key: keyof typeof defaults, max: number, min = 0) => (
    <label key={key} style={{ display: "grid", gap: 4 }}>
      <span
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
          fontSize: 12.5,
        }}
      >
        <span>{key[0].toUpperCase() + key.slice(1)} · </span>
        <span
          style={{
            fontVariantNumeric: "tabular-nums",
            fontFamily: "var(--font-mono, 'Geist Mono Variable', monospace)",
            color: "var(--muted)",
            fontSize: 12,
          }}
        >
          {settings[key]}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        value={settings[key]}
        onChange={(e) => {
          view(false);
          patch({ [key]: +e.target.value });
        }}
      />
    </label>
  );

  return (
    <div className="doc">
      <div className="row wrap between" style={{ gap: 8 }}>
        <div className="row wrap" style={{ gap: 8 }}>
          <select
            aria-label="Artboard"
            value={height}
            onChange={(e) => patch({ square: e.target.value === "1280" })}
          >
            <option value="720">Thumbnail · 1280 × 720</option>
            <option value="1280">Square · 1280 × 1280</option>
          </select>
          <span
            style={{
              fontFamily: "var(--font-mono, 'Geist Mono Variable', monospace)",
              fontSize: 11.5,
              color: "var(--muted)",
              padding: "3px 8px",
              borderRadius: 999,
              border: "1px solid var(--line)",
              background: "var(--soft)",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {width} × {height}
          </span>
        </div>
        <button
          type="button"
          className="primary"
          disabled={!ready || compare || exportState === "running"}
          onClick={save}
        >
          <Download size={14} aria-hidden />
          Export PNG
        </button>
      </div>

      <div
        style={{
          position: "relative",
          borderRadius: 12,
          border: "1px solid var(--line)",
          background: "var(--soft)",
          padding: 6,
          overflow: "hidden",
        }}
      >
        <canvas
          ref={canvas}
          width={width}
          height={height}
          style={{
            width: "100%",
            maxHeight: 360,
            objectFit: "contain",
            borderRadius: 8,
            display: "block",
          }}
          aria-label="Artwork preview"
        />
        {compare && (
          <span
            style={{
              position: "absolute",
              top: 12,
              right: 12,
              fontSize: 11.5,
              fontWeight: 600,
              padding: "3px 9px",
              borderRadius: 999,
              border: "1px solid color-mix(in srgb, var(--accent) 45%, var(--line))",
              background: "var(--surface)",
              color: "var(--accent)",
            }}
          >
            Original
          </span>
        )}
      </div>

      {status && (
        <div
          role={exportState === "failed" ? "alert" : "status"}
          aria-live="polite"
          className="row"
          style={{
            gap: 8,
            alignItems: "center",
            padding: "7px 10px",
            borderRadius: 10,
            border:
              exportState === "failed"
                ? "1px solid color-mix(in srgb, var(--bad) 45%, var(--line))"
                : "1px solid var(--line)",
            background:
              exportState === "failed"
                ? "color-mix(in srgb, var(--bad) 10%, var(--soft))"
                : "var(--soft)",
            fontSize: 12.5,
          }}
        >
          {BITS ? (
            <StatusMark
              status={exportState}
              size={14}
              color="var(--accent)"
              doneColor="var(--accent)"
              errorColor="var(--bad)"
              strike={false}
            />
          ) : null}
          <span>{status}</span>
        </div>
      )}

      <section
        aria-label="Image controls"
        style={{
          display: "grid",
          gap: 10,
          padding: 12,
          borderRadius: 12,
          border: "1px solid var(--line)",
          background: "color-mix(in srgb, var(--soft) 45%, var(--surface))",
        }}
      >
        <div className="row between" style={{ gap: 8 }}>
          <strong style={{ fontSize: 13 }}>Image</strong>
          {imageId && (
            <div className="row wrap" style={{ gap: 6 }}>
              <button
                type="button"
                aria-pressed={compare}
                style={{
                  minHeight: 28,
                  padding: "2px 9px",
                  fontSize: 12,
                  borderColor: compare ? "var(--accent)" : undefined,
                  color: compare ? "var(--accent)" : undefined,
                }}
                onClick={() => view(!compare)}
              >
                Original
              </button>
              <button
                type="button"
                style={{ minHeight: 28, padding: "2px 9px", fontSize: 12 }}
                onClick={() => {
                  view(false);
                  patch({
                    exposure: 100,
                    contrast: 100,
                    saturation: 100,
                    midpoint: 128,
                    scale: 100,
                  });
                }}
              >
                <RotateCcw size={12} aria-hidden />
                Reset image
              </button>
              <button
                type="button"
                style={{ minHeight: 28, padding: "2px 9px", fontSize: 12 }}
                onClick={() => {
                  patch({ image: "" });
                  view(false);
                }}
              >
                <Trash2 size={12} aria-hidden />
                Remove layer
              </button>
            </div>
          )}
        </div>

        <label style={{ display: "grid", gap: 4 }}>
          Image layer · JPG, PNG or WebP
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                if (
                  file.size > 10000000 ||
                  !["image/jpeg", "image/webp", "image/png"].includes(file.type)
                )
                  throw Error();
                const bitmap = await createImageBitmap(file);
                const pixels = bitmap.width * bitmap.height;
                bitmap.close();
                if (pixels > 20000000) throw Error();
                const image = "art." + uid();
                await set(image, file);
                view(false);
                patch({ image });
                setExportState("done");
                tell("Original stored in this browser.");
              } catch {
                setExportState("failed");
                tell(
                  "Choose a supported image under 10 MB and 20 megapixels.",
                );
              }
            }}
          />
        </label>

        {imageId && (
          <div className="shelf">
            {adjust("exposure", 200)}
            {adjust("contrast", 200)}
            {adjust("saturation", 250)}
            {adjust("midpoint", 240, 16)}
            {adjust("scale", 250, 100)}
          </div>
        )}
      </section>

      <section
        aria-label="Typography controls"
        style={{
          display: "grid",
          gap: 10,
          padding: 12,
          borderRadius: 12,
          border: "1px solid var(--line)",
          background: "color-mix(in srgb, var(--soft) 45%, var(--surface))",
        }}
      >
        <strong style={{ fontSize: 13 }}>Typography</strong>
        <label style={{ display: "grid", gap: 4 }}>
          Title layer
          <input
            maxLength={140}
            placeholder="Add a headline"
            value={title}
            onChange={(e) => {
              view(false);
              patch({ title: e.target.value });
            }}
          />
        </label>
        <div className="shelf">
          <label style={{ display: "grid", gap: 4 }}>
            Typeface
            <select
              value={family}
              onChange={(e) => patch({ family: e.target.value })}
            >
              <option>Geist Variable</option>
              <option>Geist Mono Variable</option>
              <option>Georgia</option>
            </select>
          </label>
          {adjust("size", 220, 18)}
          {adjust("weight", 900, 100)}
          {adjust("y", 100)}
        </div>
      </section>

      <section
        aria-label="Canvas controls"
        style={{
          display: "grid",
          gap: 10,
          padding: 12,
          borderRadius: 12,
          border: "1px solid var(--line)",
          background: "color-mix(in srgb, var(--soft) 45%, var(--surface))",
        }}
      >
        <strong style={{ fontSize: 13 }}>Canvas</strong>
        <div className="shelf">
          <label style={{ display: "grid", gap: 4 }}>
            <span className="row between" style={{ gap: 6 }}>
              <span>Text</span>
              <span
                style={{
                  fontFamily:
                    "var(--font-mono, 'Geist Mono Variable', monospace)",
                  fontSize: 11.5,
                  color: "var(--muted)",
                }}
              >
                {color}
              </span>
            </span>
            <input
              type="color"
              value={color}
              onChange={(e) => patch({ color: e.target.value })}
            />
          </label>
          <label style={{ display: "grid", gap: 4 }}>
            <span className="row between" style={{ gap: 6 }}>
              <span>Background</span>
              <span
                style={{
                  fontFamily:
                    "var(--font-mono, 'Geist Mono Variable', monospace)",
                  fontSize: 11.5,
                  color: "var(--muted)",
                }}
              >
                {background}
              </span>
            </span>
            <input
              type="color"
              value={background}
              onChange={(e) => patch({ background: e.target.value })}
            />
          </label>
        </div>

        <div
          style={{
            border: "1px solid var(--line)",
            borderRadius: 10,
            padding: "8px 10px 6px",
            background: "var(--surface)",
            display: "grid",
            gap: 6,
          }}
        >
          <div className="row between" style={{ gap: 8 }}>
            <small style={{ color: "var(--muted)", margin: 0 }}>
              Luminance histogram
            </small>
            <small style={{ color: "var(--muted)", margin: 0, fontSize: 11 }}>
              System sans-serif fallback
            </small>
          </div>
          <canvas
            width={256}
            height={52}
            ref={graph}
            aria-label="Luminance distribution"
            style={{ width: "100%", height: 52, display: "block" }}
          />
        </div>
      </section>
    </div>
  );
}
