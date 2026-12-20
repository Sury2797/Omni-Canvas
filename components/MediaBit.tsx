"use client";
import {product,air} from "../lib/air";
// Only locally decoded data URLs. Passing them to the image optimization service would expose private input.
/* eslint-disable @next/next/no-img-element */
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from "react";
import { get, set, del } from "idb-keyval";
import { ImagePlus, Trash2 } from "lucide-react";
import type { Effect } from "../lib/effects";
import StatusMark from "./bits/StatusMark";
import WarmTooltip from "./bits/WarmTooltip";

const bitsEnabled = process.env.NEXT_PUBLIC_OMNI_BITS !== "off";

function titleCard(label: string, i: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 660;
  canvas.height = 540;
  const g = canvas.getContext("2d")!;
  const hue = 211 + ((i * 9) % 28);
  const bg = g.createLinearGradient(0, 0, 640, 530);
  bg.addColorStop(0, "hsl(" + hue + " 40% 13%)");
  bg.addColorStop(1, "hsl(" + (hue + 54) + " 43% 29%)");
  g.fillStyle = bg;
  g.fillRect(0, 0, 660, 540);
  for (let j = 0; j < 50; j++) {
    g.beginPath();
    g.ellipse(
      330,
      213,
      60 + j * 2,
      136 - j * 1.2,
      j * 0.034 + i,
      0,
      2 * Math.PI,
    );
    g.strokeStyle = "hsla(" + (hue + j) + " 92% 76% / .76)";
    g.lineWidth = 2;
    g.stroke();
  }
  g.fillStyle = air("dark").ink;
  g.font = "500 33px Geist Variable, sans-serif";
  g.textAlign = "center";
  g.fillText(label, 330, 440, 575);
  return canvas.toDataURL("image/png");
}
async function readPhoto(file: File) {
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
    file.size > 8000000
  )
    throw Error();
  const image = await createImageBitmap(file);
  try {
    const factor = Math.min(1, 1400 / Math.max(image.width, image.height)),
      canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * factor));
    canvas.height = Math.max(1, Math.round(image.height * factor));
    canvas
      .getContext("2d")!
      .drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/webp", 0.9);
  } finally {
    image.close();
  }
}
type Photo = { image: string; title: string };
export function MediaBit({
  name,
  labels,
  View,
  active,
}: {
  name: Effect;
  labels: string[];
  View: ComponentType<Record<string, unknown>>;
  active: boolean;
}) {
  const host = useRef<HTMLDivElement>(null),
    key = useRef("");
  const [photos, update] = useState<Photo[]>([]),
    [message, say] = useState(""),
    [busy, wait] = useState(false);
  const picker = (
    <label className="pick-photo inline-flex items-center gap-1.5 border border-[var(--line)] text-[13px] font-medium transition-colors hover:bg-[var(--hover)]">
      <ImagePlus size={14} aria-hidden="true" />
      <span>Choose images</span>
      <input
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        disabled={busy}
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = "";
          if (files.length) void choose(files);
        }}
      />
    </label>
  );
  useEffect(() => {
    let alive = true;
    const id = host.current?.closest("article")?.dataset.id;
    if (!id) return;
    key.current = "omni.photos." + id;
    get<Photo[]>(key.current)
      .then((p) => {
        if (alive && p) update(p);
      })
      .catch(() => {
        if (alive) say("Local photos unavailable");
      });
    return () => {
      alive = false;
    };
  }, []);
  async function choose(files: File[]) {
    if (!key.current || busy) return;
    wait(true);
    try {
      if (files.length > 10) throw Error();
      const next: Photo[] = [];
      for (const file of files)
        next.push({ image: await readPhoto(file), title: file.name });
      if (next.length) await set(key.current, next);
      else await del(key.current);
      update(next);
      say("");
    } catch {
      say(
        "Choose up to ten JPEG, PNG or WebP files under 8 MB each. Check available storage.",
      );
    } finally {
      wait(false);
    }
  }
  const props = useMemo(() => {
    const entries = photos.length
      ? photos
      : labels.map((title, i) => ({ image: titleCard(title, i), title }));
    const repeat = Array.from(
      { length: Math.max(entries.length, 4) },
      (_, i) => entries[i % entries.length],
    );
    const images = repeat.map((x) => x.image);
    const items = repeat.map(({ image, title }, i) => ({
      id: "image-" + i,
      image,
      img: image,
      src: image,
      alt: title,
      text: title,
      title,
      label: title,
      caption: title,
      background: air("dark").surface,
      color: air("dark").ink,
      width: 660,
      height: 540,
    }));
    const { image: src, title: alt } = entries[0];
    const download = () => {
      const a = document.createElement("a");
      a.href = src;
      a.download = photos.length ? product+".webp" : product+".png";
      a.click();
    };
    const single = {
      src,
      alt,
      image: src,
      imageSrc: src,
      mediaType: "image",
      text: labels[0],
      title: labels[0],
    };
    switch (name) {
      case "ImageTrail":
        return { items: images, size: 105 };
      case "GridMotion":
        return { items: images };
      case "ProfileCard":
        return {
          avatarUrl: src,
          iconUrl: src,
          miniAvatarUrl: src,
          name: labels[0],
          title: alt,
          handle: product,
          status: "Local",
          contactText: "Download",
          onContactClick: download,
        };
      case "PinCluster":
        return {
          pins: entries.map((p, i) => ({
            id: String(i),
            title: p.title,
            detail: labels[i % labels.length],
          })),
          children: <img alt={alt} src={src} />,
        };
      case "Lanyard":
        return { frontImage: src, backImage: images[1], strapColor: air().action };
      case "TiltedCard":
        return {
          ...single,
          altText: alt,
          captionText: alt,
          containerWidth: "100%",
          containerHeight: "230px",
          imageWidth: "230px",
          imageHeight: "200px",
        };
      case "HoloCard":
        return { ...single, width: 185 };
      case "PaperCrumple":
        return { ...single, width: 190, height: 160, sceneHeight: 240 };
      case "FocusLens":
        return { ...single, width: 274 };
      case "StickerPeel":
        return { ...single, width: 165 };
      case "DecayCard":
        return { ...single, width: 225, height: 190 };
      case "DomeGallery":
        return { images: items, minRadius: 260, segments: 18 };
      case "OrbitImages":
        return { images, itemSize: 58, width: 320, height: 236, radius: 87 };
      case "BounceCards":
        return {
          images,
          cardSize: 100,
          containerHeight: 235,
          containerWidth: 320,
        };
      case "Stack":
        return {
          cards: items.map((x) => <img key={x.id} alt={x.alt} src={x.src} />),
        };
      case "ScrollExpand":
        return {
          ...single,
          useWindowScroll: false,
          scrollHint: "Scroll to enlarge",
        };
      case "CircularGallery":
        return {
          items,
          font: "bold 21px sans-serif",
          openOnClick: false,
          dpr: 1,
        };
      case "Masonry":
        return { items, columns: 2 };
      case "CardSwap":
        return {
          items,
          width: 200,
          height: 142,
          cardDistance: 26,
          verticalDistance: 30,
        };
      case "AccordionGallery":
        return { items, height: 225, gap: 4 };
      case "DepthCarousel":
        return { items, cardHeight: 162, cardWidth: 145 };
      case "CircularCarousel":
      case "FlexCarousel":
      case "ChromaGrid":
      case "DriftWall":
      case "FlyingPosters":
      case "InfiniteMenu":
      case "InfiniteSpiral":
      case "LiquidDrag":
      case "MorphSlider":
        return {
          items,
          cardWidth: 146,
          cardHeight: 178,
          columns: 2,
          showInfo: false,
          maxDpr: 1,
        };
      default:
        return single;
    }
  }, [name, photos, labels]);
  return (
    <div ref={host} className="picture-tool">
      <div className="picture-stage">
        {active ? (
          <View {...props} />
        ) : photos.length ? (
          <img src={photos[0].image} alt={photos[0].title} />
        ) : (
          <span className="px-4 py-3 text-center text-[15px] font-medium tracking-tight text-[var(--ink)]">
            {labels[0]}
          </span>
        )}
      </div>
      <div className="row gap-2">
        {bitsEnabled ? (
          <WarmTooltip
            content="Up to 10 JPEG, PNG, or WebP files under 8 MB each"
            size="sm"
          >
            {picker}
          </WarmTooltip>
        ) : (
          picker
        )}
        {photos.length > 0 && (
          <button
            type="button"
            disabled={busy}
            className="inline-flex items-center gap-1.5"
            onClick={() => void choose([])}
          >
            <Trash2 size={14} aria-hidden="true" />
            Clear {photos.length}
          </button>
        )}
        {message ? (
          <small
            role="alert"
            className="w-full text-center font-medium"
            style={{ color: "var(--bad)" }}
          >
            {message}
          </small>
        ) : busy ? (
          bitsEnabled ? (
            <StatusMark
              status="running"
              size={14}
              color="var(--link)"
              fontSize={12}
              label="Reading…"
            />
          ) : (
            <small role="status" aria-live="polite">
              Reading…
            </small>
          )
        ) : photos.length ? (
          bitsEnabled ? (
            <StatusMark
              status="done"
              size={13}
              color="var(--link)"
              doneColor="var(--ok)"
              strike={false}
              fontSize={12}
              label="Saved on device"
            />
          ) : (
            <small role="status" aria-live="polite">
              Saved on device
            </small>
          )
        ) : (
          <small role="status" aria-live="polite">
            Using title artwork
          </small>
        )}
      </div>
    </div>
  );
}
