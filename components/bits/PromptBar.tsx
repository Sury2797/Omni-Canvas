'use client';

import {air, rgbBytes, product} from '../../lib/air';
import React, {
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode
} from 'react';
import { animate, useMotionValue, useMotionValueEvent, useReducedMotion } from 'motion/react';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import {
  ArrowDown01Icon,
  Cancel01Icon,
  File02Icon,
  Mic01Icon,
  PlusSignIcon,
  Tick02Icon
} from '@hugeicons/core-free-icons';

export interface PromptBarSource {
  key: string;
  name: string;
  description?: string;
  icon?: ReactNode | IconSvgElement;
  attach?: boolean;
}

export interface PromptBarCommand {
  icon?: ReactNode | IconSvgElement;
  key: string;
  name: string;
  description?: string;
}

export interface PromptBarModel {
  key: string;
  name: string;
  tag?: string;
}

export interface PromptBarSendDetail {
  attachments: string[];
  model?: PromptBarModel;
  effort?: string;
}

export type PromptBarGlowMode = 'max' | 'active' | 'always';

export interface PromptBarProps {
  value: string;
  onValueChange: (text: string) => void;
  toolbar?: ReactNode;
  onPick: (key: string, rest: string) => void;
  editorRef: React.RefObject<HTMLTextAreaElement | null>;
  placeholder?: string;
  sources?: PromptBarSource[];
  commands?: PromptBarCommand[];
  models?: PromptBarModel[];
  defaultModel?: string;
  onModelChange?: (model: PromptBarModel) => void;
  efforts?: string[];
  defaultEffort?: string;
  onEffortChange?: (effort: string) => void;
  busy?: boolean;
  onSend?: (text: string, detail: PromptBarSendDetail) => void;
  onStop?: () => void;
  onAttach?: () => string | string[] | void | Promise<string | string[] | void>;
  onDictate?: () => string | void | Promise<string | void>;
  background?: string;
  color?: string;
  menuBackground?: string;
  sparkColor?: string;
  sparkBoost?: number;
  glowMode?: PromptBarGlowMode;
  width?: number;
  radius?: number;
  maxRows?: number;
  morphDuration?: number;
  squash?: number;
  tilt?: number;
  pressScale?: number;
  className?: string;
}

type Row = {
  key: string;
  name: string;
  description?: string;
  tag?: string;
  icon?: ReactNode | IconSvgElement;
  attach?: boolean;
};
type Token = { kind: 'at' | 'slash'; query: string; start: number };
type GlowState = 'off' | 'soft' | 'full';
type RGB = [number, number, number];
type Palette = { sparkRgb: RGB; sparkInk: string; isLightBg: boolean };
type Latest = Pick<PromptBarProps, 'onSend' | 'onStop' | 'onAttach' | 'onDictate' | 'onEffortChange' | 'onModelChange'>;

interface SendGlyphProps {
  busy: boolean;
  morphDuration: number;
  squash: number;
  tilt: number;
}

const ARROW_UP = [12, 4, 19, 11, 12.35, 4.35, 12.35, 20, 11.65, 20, 11.65, 4.35, 5, 11];
const SQUARE = [12, 6, 18, 6, 18, 12, 18, 18, 6, 18, 6, 12, 6, 6];
const EASE_IN_OUT: [number, number, number, number] = [0.77, 0, 0.175, 1];
const LINE = 22;
const LIGHT_DURATION = 340;
const DEFAULT_SPARK_RGB: RGB = rgbBytes(air().action);
const DEFAULT_BG_RGB: RGB = rgbBytes(air('dark').surface);

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const pathAt = (a: number[], b: number[], t: number) => {
  let d = '';
  for (let i = 0; i < a.length; i += 2) {
    d += `${i ? 'L' : 'M'}${mix(a[i], b[i], t).toFixed(2)} ${mix(a[i + 1], b[i + 1], t).toFixed(2)}`;
  }
  return `${d}Z`;
};

const parseToken = (draft: string): Token | null => {
  const m = /(^|\s)([@/])([\p{L}\p{M}\p{N}_-]*)$/u.exec(draft);
  if (!m) return null;
  return { kind: m[2] === '@' ? 'at' : 'slash', query: m[3].toLowerCase(), start: m.index + m[1].length };
};

const parseStaticRgb = (raw: string): RGB | null => {
  const s = raw.trim();
  const rgbMatch = s.match(/^rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  if (rgbMatch) {
    return [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])];
  }
  const hexMatch = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (hexMatch) {
    const h = hexMatch[1];
    if (h.length === 3) {
      return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
    }
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  return null;
};

let colorProbeCtx: CanvasRenderingContext2D | null | undefined;
const parseCssColorRgb = (raw: string): RGB | null => {
  const direct = parseStaticRgb(raw);
  if (direct) return direct;
  if (typeof document === 'undefined' || !raw.trim()) return null;
  if (colorProbeCtx === undefined) {
    const probe = document.createElement('canvas');
    probe.width = 1;
    probe.height = 1;
    colorProbeCtx = probe.getContext('2d', { willReadFrequently: true });
  }
  if (!colorProbeCtx) return null;
  colorProbeCtx.clearRect(0, 0, 1, 1);
  colorProbeCtx.fillStyle = '#010203';
  colorProbeCtx.fillStyle = raw.trim();
  colorProbeCtx.fillRect(0, 0, 1, 1);
  const data = colorProbeCtx.getImageData(0, 0, 1, 1).data;
  return data[3] > 0 ? [data[0], data[1], data[2]] : null;
};

const relativeLuminance = ([r, g, b]: RGB): number => {
  const lin = (c: number) => {
    const v = Math.min(255, Math.max(0, c)) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};

const derivePalette = (sparkRgb: RGB, bgRgb: RGB): Palette => ({
  sparkRgb,
  sparkInk: relativeLuminance(sparkRgb) > 0.34 ? air().ink : air().onAction,
  isLightBg: relativeLuminance(bgRgb) >= 0.45
});

const samePalette = (a: Palette, b: Palette) =>
  a.isLightBg === b.isLightBg &&
  a.sparkInk === b.sparkInk &&
  a.sparkRgb[0] === b.sparkRgb[0] &&
  a.sparkRgb[1] === b.sparkRgb[1] &&
  a.sparkRgb[2] === b.sparkRgb[2];

const renderIcon = (icon: ReactNode | IconSvgElement | undefined, size: number) => {
  if (!icon) return null;
  return isValidElement(icon) ? icon : <HugeiconsIcon icon={icon as IconSvgElement} size={size} strokeWidth={1.8} />;
};

const VERTEX = `#version 300 es
out vec2 uv;
void main(){
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

// Hue-preserving fluted caustic wave derived strictly from `accent` so any sparkColor harmonizes cleanly.
const FRAGMENT = `#version 300 es
precision highp float;
in vec2 uv;
uniform float time;
uniform float power;
uniform float intensity;
uniform vec3 accent;
out vec4 fragColor;

float grain(vec2 p) {
  return fract(52.982 * fract(dot(p, vec2(0.06711,0.00584))));
}

void main(){
  float t = time * 0.78;
  float x = uv.x;
  float y = uv.y;
  float p = clamp(power, 0.0, 2.0);
  float edge = pow(abs(x * 2.0 - 1.0), 3.0);
  float z = y / (0.28 + edge * 0.46 + p * 0.09);
  float flute = fract(uv.x * 64.0 + y * (2.9 * x - 1.45)) - 0.5;
  float lens = flute / sqrt(0.35 - flute * flute);
  float a = x * 7.0 + 1.25 * sin(x * 3.2 + t) + 0.15 * lens;
  float v = z * 2.3 - a - 0.95 * sin(1.7 * a - t - z) + sin(t) * 2.2;
  float f = 0.5 + 0.5 * cos(v * 2.0);
  float shine = pow(f, 7.0) * (0.42 + 0.32 * cos(a + 1.6 * t));
  float light = 0.24 + f * 0.72 + shine + 0.085 * lens;
  light *= exp(-z * 1.72) * (1.28 + p * 0.72) * intensity;
  float bloom = smoothstep(0.62, 1.95, light);
  vec3 deep = mix(accent * 0.48, accent * accent, 0.45);
  vec3 mid = clamp(accent, 0.0, 1.0);
  vec3 warm = clamp(mix(accent, vec3(0.96, 0.99, 0.94), 0.34) * 1.08, 0.0, 1.0);
  vec3 c = mix(deep, mid, smoothstep(0.0, 0.52, light));
  c = mix(c, warm, smoothstep(0.46, 1.05, light));
  c = mix(c, mix(accent, vec3(0.98, 1.0, 0.94), 0.8), bloom);
  float alpha = (1.0 - exp(-light * 1.38)) * (1.0 - smoothstep(0.18, 0.82, y));
  alpha *= 1.0 - 0.54 * smoothstep(0.055, 0.26, y);
  alpha += (grain(gl_FragCoord.xy) - 0.5) * 0.09 * smoothstep(0.0, 0.18, alpha);
  fragColor = vec4(c, clamp(alpha, 0.0, 1.0));
}`;

function SendGlyph({ busy, morphDuration, squash, tilt }: SendGlyphProps) {
  const reduce = useReducedMotion();
  const svgRef = useRef<SVGSVGElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const dir = useRef(busy ? 1 : -1);
  const t = useMotionValue(busy ? 1 : 0);

  useEffect(() => {
    const target = busy ? 1 : 0;
    dir.current = busy ? 1 : -1;
    if (t.get() === target) return undefined;
    const controls = animate(
      t,
      target,
      reduce ? { duration: 0 } : { duration: morphDuration / 1000, ease: EASE_IN_OUT }
    );
    return () => controls.stop();
  }, [busy, morphDuration, reduce, t]);

  useMotionValueEvent(t, 'change', v => {
    pathRef.current?.setAttribute('d', pathAt(ARROW_UP, SQUARE, v));
    const goo = reduce ? 0 : Math.sin(v * Math.PI);
    const sx = 1 - squash * goo;
    if (svgRef.current) {
      svgRef.current.style.transform = goo ? `rotate(${dir.current * tilt * goo}deg) scale(${sx}, ${1 / sx})` : '';
    }
  });

  return (
    <svg
      ref={svgRef}
      className="block size-5 origin-center"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="currentColor"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    >
      <path ref={pathRef} d={pathAt(ARROW_UP, SQUARE, t.get())} />
    </svg>
  );
}

const STYLE = `
@keyframes prompt-bar-pop { from { opacity: 0; transform: translateY(4px) scale(0.98); } }
@keyframes prompt-bar-tide {
  to { background-position: 100% 50%; }
}
@keyframes prompt-bar-eq { 0%, 100% { transform: scaleY(0.35); } 50% { transform: scaleY(1); } }
@keyframes prompt-bar-sheen {
  0% { background-position: 0% 50%; }
  100% { background-position: 100% 50%; }
}
@keyframes prompt-bar-pulse {
  0%, 100% { box-shadow: 0 0 0 2px color-mix(in srgb, var(--pb-spark) 28%, transparent); }
  50% { box-shadow: 0 0 0 5px color-mix(in srgb, var(--pb-spark) 14%, transparent); }
}
.pb-sheen {
  position: absolute;
  inset: 0;
  z-index: 0;
  border-radius: inherit;
  padding: 1px;
  pointer-events: none;
  background: linear-gradient(
    115deg,
    transparent 16%,
    color-mix(in srgb, var(--pb-spark) 56%, transparent) 38%,
    color-mix(in srgb, var(--pb-spark) 88%, white) 50%,
    color-mix(in srgb, var(--pb-spark) 42%, transparent) 62%,
    transparent 84%
  );
  background-size: 220% 100%;
  background-position: 50% 50%;
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  mask-composite: exclude;
  opacity: 0;
  transition: opacity var(--pb-fade);
  animation: prompt-bar-sheen 6.4s ease-in-out infinite alternate;
  animation-play-state: paused;
}
.pb-sheen[data-glow='soft'] {
  opacity: 0.56;
  animation-play-state: running;
}
.pb-sheen[data-glow='full'] {
  opacity: 0.94;
  animation-duration: 3.2s;
  animation-play-state: running;
}
.pb-wave:not([data-ready]) {
  background:
    radial-gradient(ellipse 40% 50% at 30% 115%, color-mix(in srgb, var(--pb-spark) 80%, white), transparent),
    radial-gradient(ellipse 30% 75% at 80% 125%, var(--pb-spark), transparent),
    linear-gradient(transparent 66%, color-mix(in srgb, var(--pb-spark) 25%, transparent));
  background-size: 145% 100%;
  background-position: 50% 50%;
}
@media (prefers-reduced-motion: no-preference) {
  .pb-wave[data-on]:not([data-ready]):not([data-still]) {
    animation: prompt-bar-tide 4.5s ease-in-out infinite alternate;
  }
}
.pb-shell [data-armed] {
  background: color-mix(in srgb, var(--pb-spark) 88%, white);
  color: var(--pb-spark-ink);
}
.pb-shell [data-armed]:hover {
  background: color-mix(in srgb, var(--pb-spark) 73%, white);
}
.pb-shell [role="option"][aria-selected="true"] > span:first-child > svg {
  color: var(--pb-accent);
}
.pb-shell [role="option"] { min-height: 44px; }
.pb-shell [role="listbox"] { overscroll-behavior: contain; }
.pb-send-busy {
  animation: prompt-bar-pulse 1.8s ease-in-out infinite;
}
@media (prefers-reduced-motion: reduce) {
  .pb-sheen { animation: none; background-position: 50% 50%; }
  .pb-send-busy { animation: none; box-shadow: 0 0 0 2px color-mix(in srgb, var(--pb-spark) 30%, transparent); }
}
@media (forced-colors: active) {
  .pb-sheen, .pb-wave { display: none; }
}
`;

const PromptBar: React.FC<PromptBarProps> = ({
  value: draft,
  onValueChange,
  toolbar,
  onPick,
  editorRef: inputRef,
  placeholder = 'Ask '+product,
  sources = [],
  commands = [],
  models = [],
  defaultModel = '',
  onModelChange,
  efforts = [],
  defaultEffort = '',
  onEffortChange,
  busy = false,
  onSend,
  onStop,
  onAttach,
  onDictate,
  background = 'var(--surface)',
  color = 'var(--ink)',
  menuBackground = 'var(--surface)',
  sparkColor = 'var(--action)',
  sparkBoost = 0.6,
  glowMode = 'always',
  width = 900,
  radius = 28,
  maxRows = 5,
  morphDuration = 240,
  squash = 0.3,
  tilt = 8,
  pressScale = 0.96,
  className = ''
}) => {
  const reduce = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLSpanElement>(null);
  const glowRef = useRef<HTMLSpanElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const lightRef = useRef<HTMLCanvasElement>(null);
  const charge = useRef(0);
  const targetIntensityRef = useRef(0);
  const sparkRgbRef = useRef<RGB>(parseStaticRgb(sparkColor) ?? DEFAULT_SPARK_RGB);
  const syncAccentRef = useRef<(() => void) | null>(null);
  const redrawRef = useRef<(() => void) | null>(null);
  const menuPointerRef = useRef(false);
  const rowRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const lastOpen = useRef<string | null>(null);
  const lastAnnouncedMenu = useRef<string>('');
  const dictation = useRef(0);
  const latest = useRef<Latest>({});
  latest.current = { onSend, onStop, onAttach, onDictate, onEffortChange, onModelChange };

  const setDraft = (next: React.SetStateAction<string>) => onValueChange(typeof next === 'string' ? next : next(draft));
  const [attachments, setAttachments] = useState<string[]>([]);
  const [modelKey, setModelKey] = useState(defaultModel);
  const [plusOpen, setPlusOpen] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);
  const [effortOpen, setEffortOpen] = useState(false);
  const [selection, setEffortIndex] = useState(() => {
    const i = efforts.indexOf(defaultEffort);
    return i >= 0 ? i : Math.max(0, Math.floor((efforts.length - 1) / 2));
  });
  const [dismissed, setDismissed] = useState(false);
  const [active, setActive] = useState(0);
  const [listening, setListening] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [focused, setFocused] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [palette, setPalette] = useState<Palette>(() =>
    derivePalette(parseStaticRgb(sparkColor) ?? DEFAULT_SPARK_RGB, parseStaticRgb(background) ?? DEFAULT_BG_RGB)
  );

  const model = models.find(m => m.key === modelKey) ?? models[0];
  const menuId = useId();
  const token = !focused || dismissed || modelOpen || effortOpen ? null : parseToken(draft);
  const open = plusOpen
    ? 'at'
    : (token?.kind ?? (modelOpen ? 'model' : effortOpen && efforts.length ? 'effort' : null));
  const query = plusOpen ? '' : (token?.query ?? '');
  const list = useMemo<Row[]>(() => {
    if (open === 'at') return sources.filter(s => s.name.toLowerCase().includes(query));
    if (open === 'slash') {
      const prefix = commands.filter(c => c.name.replace(/^\//, '').toLowerCase().startsWith(query));
      const related = commands.filter(c => !prefix.includes(c) &&
        [c.name, c.description, c.key].some(s => s?.toLowerCase().includes(query)));
      return [...prefix, ...related];
    }
    if (open === 'model') return models;
    return [];
  }, [open, query, sources, commands, models]);
  const cursor = Math.min(active, Math.max(0, list.length - 1));
  const canSend = draft.trim().length > 0 || attachments.length > 0;
  const armed = busy || canSend;
  const effortIndex = Math.min(selection, Math.max(0, efforts.length - 1));
  const level = efforts[effortIndex] ?? '';
  const fraction = effortIndex / Math.max(1, efforts.length - 1);
  const maxed = busy || (efforts.length > 1 && effortIndex === efforts.length - 1);

  const glowState: GlowState =
    glowMode === 'max'
      ? maxed
        ? 'full'
        : 'off'
      : glowMode === 'always'
        ? maxed || (focused && canSend)
          ? 'full'
          : 'soft'
        : maxed
          ? 'full'
          : focused || canSend
            ? 'soft'
            : 'off';
  const wantsLight = glowState !== 'off';

  const [illuminated, setIlluminated] = useState(wantsLight);
  useEffect(() => {
    if (illuminated === wantsLight) return undefined;
    if (wantsLight || reduce) {
      setIlluminated(wantsLight);
      return undefined;
    }
    const timer = window.setTimeout(() => setIlluminated(false), LIGHT_DURATION);
    return () => clearTimeout(timer);
  }, [illuminated, wantsLight, reduce]);

  const readPalette = useCallback(() => {
    const probe = probeRef.current;
    const computedSpark = probe ? getComputedStyle(probe).color : sparkColor;
    const computedBg = probe ? getComputedStyle(probe).backgroundColor : background;
    const sparkRgb = parseCssColorRgb(computedSpark) ?? parseCssColorRgb(sparkColor) ?? DEFAULT_SPARK_RGB;
    const bgRgb = parseCssColorRgb(computedBg) ?? parseCssColorRgb(background) ?? DEFAULT_BG_RGB;
    sparkRgbRef.current = sparkRgb;
    const next = derivePalette(sparkRgb, bgRgb);
    setPalette(prev => (samePalette(prev, next) ? prev : next));
    syncAccentRef.current?.();
    redrawRef.current?.();
  }, [sparkColor, background]);

  useLayoutEffect(() => {
    readPalette();
  }, [readPalette]);

  useEffect(() => {
    const observer = new MutationObserver(() => readPalette());
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'class', 'style']
    });
    return () => observer.disconnect();
  }, [readPalette]);

  useEffect(() => {
    const base = glowState === 'full' ? 1.0 : glowState === 'soft' ? 0.64 : 0.0;
    targetIntensityRef.current = palette.isLightBg ? base * 0.72 : base;
    if (glowState === 'full' && !reduce && sparkBoost > 0) {
      charge.current = Math.min(1.6, Math.max(charge.current, 0.72 * sparkBoost));
    }
    redrawRef.current?.();
  }, [glowState, palette.isLightBg, reduce, sparkBoost]);

  const focusInput = () => inputRef.current?.focus({ preventScroll: true });
  const closeMenus = useCallback(() => {
    setPlusOpen(false);
    setModelOpen(false);
    setEffortOpen(false);
  }, []);

  useEffect(() => {
    const clearPointer = () => {
      menuPointerRef.current = false;
    };
    window.addEventListener('pointerup', clearPointer);
    window.addEventListener('pointercancel', clearPointer);
    return () => {
      window.removeEventListener('pointerup', clearPointer);
      window.removeEventListener('pointercancel', clearPointer);
    };
  }, []);

  useEffect(() => {
    rowRefs.current.length = list.length;
  }, [list.length]);

  useEffect(() => {
    if (!open) {
      lastAnnouncedMenu.current = '';
      return;
    }
    let nextMessage = '';
    if (open === 'effort') {
      nextMessage = level ? `Effort ${level}` : 'Effort slider';
    } else if (list.length === 0) {
      nextMessage = `No matches for ${query}`;
    } else {
      const noun =
        open === 'at'
          ? list.length === 1
            ? 'source'
            : 'sources'
          : open === 'slash'
            ? list.length === 1
              ? 'command'
              : 'commands'
            : list.length === 1
              ? 'model'
              : 'models';
      nextMessage = `${list.length} ${noun} available`;
    }
    if (nextMessage !== lastAnnouncedMenu.current) {
      lastAnnouncedMenu.current = nextMessage;
      setAnnouncement(nextMessage);
    }
  }, [open, list.length, query, level]);

  // Keep the command list reachable when the dock moves or a phone keyboard opens.
  useLayoutEffect(() => {
    const anchor = rootRef.current;
    const popup = popupRef.current;
    if (!open || !anchor || !popup) return;
    const viewport = window.visualViewport;
    const place = () => {
      const rect = anchor.getBoundingClientRect();
      const top = viewport?.offsetTop ?? 0;
      const above = rect.top - top;
      const below = top + (viewport?.height ?? window.innerHeight) - rect.bottom;
      const down = below > above && above < 320;
      popup.style.bottom = down ? 'auto' : 'calc(100% + 8px)';
      popup.style.top = down ? 'calc(100% + 8px)' : 'auto';
      popup.style.transformOrigin = down ? 'center top' : 'center bottom';
      popup.style.maxHeight = Math.min(300, Math.max(52, Math.floor((down ? below : above) - 20))) + 'px';
    };
    place();
    const resize = new ResizeObserver(place);
    resize.observe(anchor);
    const dock = anchor.closest('.dock');
    if (dock) resize.observe(dock);
    window.addEventListener('resize', place);
    viewport?.addEventListener('resize', place);
    viewport?.addEventListener('scroll', place);
    return () => {
      resize.disconnect();
      window.removeEventListener('resize', place);
      viewport?.removeEventListener('resize', place);
      viewport?.removeEventListener('scroll', place);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (open === 'effort') {
      rootRef.current?.querySelector<HTMLElement>('[role="slider"]')?.focus({ preventScroll: true });
      return;
    }
    const glow = glowRef.current;
    if (!glow || !open) return;
    const row = rowRefs.current[cursor];
    if (!row) {
      glow.style.opacity = '0';
      return;
    }
    const fresh = lastOpen.current !== open;
    lastOpen.current = open;
    if (fresh) glow.style.transition = 'none';
    const menu = row.parentElement;
    if (menu) {
      if (row.offsetTop < menu.scrollTop) menu.scrollTop = row.offsetTop;
      if (row.offsetTop + row.offsetHeight > menu.scrollTop + menu.clientHeight)
        menu.scrollTop = row.offsetTop + row.offsetHeight - menu.clientHeight;
    }
    glow.style.top = `${row.offsetTop}px`;
    glow.style.height = `${row.offsetHeight}px`;
    glow.style.opacity = '1';
    if (fresh) {
      void glow.offsetHeight;
      glow.style.transition = '';
    }
  }, [open, cursor, list]);

  useEffect(() => {
    if (!open) lastOpen.current = null;
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: globalThis.PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        closeMenus();
        setDismissed(true);
      }
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open, closeMenus]);

  const resizeInput = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = '0px';
    const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
    const max = LINE * Math.max(1, Math.min(maxRows, Math.floor(viewportHeight / (5 * LINE))));
    const measured = Math.max(LINE, el.scrollHeight);
    el.style.height = `${Math.min(measured, max)}px`;
    el.style.overflowY = measured > max ? 'auto' : 'hidden';
  }, [inputRef, maxRows]);

  useLayoutEffect(() => {
    resizeInput();
  }, [draft, maxRows, width, resizeInput]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return undefined;
    let lastWidth = el.clientWidth;
    const ro = new ResizeObserver(() => {
      const nextWidth = el.clientWidth;
      if (nextWidth !== lastWidth) {
        lastWidth = nextWidth;
        resizeInput();
      }
    });
    ro.observe(el);
    window.addEventListener('resize', resizeInput);
    window.visualViewport?.addEventListener('resize', resizeInput);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', resizeInput);
      window.visualViewport?.removeEventListener('resize', resizeInput);
    };
  }, [inputRef, resizeInput]);

  useEffect(
    () => () => {
      dictation.current += 1;
    },
    []
  );

  useEffect(() => {
    const canvas = lightRef.current;
    if (!canvas || !illuminated) return undefined;
    if (reduce || sparkBoost <= 0 || window.matchMedia('(forced-colors: active)').matches) return;
    const gl = canvas.getContext('webgl2', { premultipliedAlpha: false, antialias: false, depth: false });
    if (!gl) return undefined;
    let frame = 0;
    let last = 0;
    let t = 0;
    let energy = 0;
    let curIntensity = targetIntensityRef.current * 0.35;
    let visible = false;
    let pageVisible = document.visibilityState === 'visible';
    let program: WebGLProgram | null = null;
    let timeLoc: WebGLUniformLocation | null = null;
    let powerLoc: WebGLUniformLocation | null = null;
    let intensityLoc: WebGLUniformLocation | null = null;
    let accentLoc: WebGLUniformLocation | null = null;
    charge.current = Math.min(1.6, Math.max(charge.current, 0.55 * sparkBoost));

    const uploadAccent = () => {
      if (!program || !accentLoc) return;
      const [r, g, b] = sparkRgbRef.current;
      gl.useProgram(program);
      gl.uniform3f(accentLoc, r / 255, g / 255, b / 255);
    };

    const draw = (now: number) => {
      if (!program) return;
      // Let the wave settle into a lower-cost idle cadence after interaction.
      const interval = energy > 0.05 || charge.current > 0.05 || canvas.dataset.glow === 'full' ? 30 : 60;
      if (last && now - last < interval) {
        frame = requestAnimationFrame(draw);
        return;
      }
      const dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
      last = now;
      charge.current *= Math.exp(-3.0 * dt);
      energy += (charge.current - energy) * (1 - Math.exp(-11 * dt));
      curIntensity += (targetIntensityRef.current - curIntensity) * (1 - Math.exp(-8 * dt));
      t += dt * (0.56 + energy * 0.88);
      gl.uniform1f(timeLoc, t);
      gl.uniform1f(powerLoc, energy);
      gl.uniform1f(intensityLoc, curIntensity);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (visible && pageVisible) frame = requestAnimationFrame(draw);
    };

    const sync = () => {
      cancelAnimationFrame(frame);
      last = 0;
      if (visible && pageVisible && program) draw(performance.now());
    };

    syncAccentRef.current = uploadAccent;
    redrawRef.current = sync;

    const init = () => {
      const next = gl.createProgram();
      if (!next) return;
      const attach = (type: number, source: string) => {
        const shader = gl.createShader(type);
        if (!shader) return;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(next, shader);
        gl.deleteShader(shader);
      };
      attach(gl.VERTEX_SHADER, VERTEX);
      attach(gl.FRAGMENT_SHADER, FRAGMENT);
      gl.linkProgram(next);
      if (!gl.getProgramParameter(next, gl.LINK_STATUS)) {
        gl.deleteProgram(next);
        return;
      }
      program = next;
      canvas.dataset.ready = '';
      gl.useProgram(program);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      timeLoc = gl.getUniformLocation(program, 'time');
      powerLoc = gl.getUniformLocation(program, 'power');
      intensityLoc = gl.getUniformLocation(program, 'intensity');
      accentLoc = gl.getUniformLocation(program, 'accent');
      uploadAccent();
      sync();
    };

    const lost = (event: Event) => {
      event.preventDefault();
      delete canvas.dataset.ready;
      cancelAnimationFrame(frame);
      program = null;
    };
    const onVis = () => {
      pageVisible = document.visibilityState === 'visible';
      sync();
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(canvas);
    document.addEventListener('visibilitychange', onVis);
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', init);
    init();
    return () => {
      syncAccentRef.current = null;
      redrawRef.current = null;
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', init);
      cancelAnimationFrame(frame);
      delete canvas.dataset.ready;
      gl.useProgram(null);
      gl.deleteProgram(program);
    };
  }, [illuminated, reduce, sparkBoost]);

  const setEffort = (i: number) => {
    const next = Math.max(0, Math.min(efforts.length - 1, i));
    if (next === effortIndex) return;
    setEffortIndex(next);
    latest.current.onEffortChange?.(efforts[next]);
  };
  const effortFromPointer = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const k = (e.clientX - rect.left - 14) / Math.max(1, rect.width - 28);
    const position = efforts.length > 1 ? Math.min(1, Math.max(0, k)) : 0;
    e.currentTarget.style.setProperty('--pb-drag', String(position));
    setEffort(Math.round(position * (efforts.length - 1)));
  };
  const onEffortKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step =
      e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
    if (step) {
      e.preventDefault();
      setEffort(effortIndex + step);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setEffort(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setEffort(efforts.length - 1);
    } else if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setDismissed(true);
      setEffortOpen(false);
      focusInput();
    }
  };

  const pick = (row: Row) => {
    if (open === 'model') {
      setModelKey(row.key);
      const chosen = models.find(m => m.key === row.key);
      if (chosen) latest.current.onModelChange?.(chosen);
      setModelOpen(false);
      setAnnouncement(`Model set to ${row.name}`);
      focusInput();
      return;
    }
    const head = token ? draft.slice(0, token.start) : draft;
    if (row.attach) {
      if (token) setDraft(head);
      Promise.resolve(latest.current.onAttach?.()).then(
        files => {
          if (!files) return;
          const added = Array.isArray(files) ? files : [files];
          if (!added.length) return;
          setAttachments(a => [...a, ...added]);
          setAnnouncement(added.length === 1 ? `Attached ${added[0]}` : `Attached ${added.length} files`);
        },
        () => {
          setAnnouncement('Could not attach file');
        }
      );
    } else {
      onPick(row.key, head);
    }
    setPlusOpen(false);
    setDismissed(false);
    focusInput();
  };

  const send = () => {
    if (!canSend || busy) return;
    latest.current.onSend?.(draft.trim(), { attachments, model, effort: level });
    setAttachments([]);
    setDismissed(false);
    closeMenus();
    focusInput();
  };

  const toggleListen = () => {
    closeMenus();
    setDismissed(true);
    if (listening) {
      dictation.current += 1;
      setListening(false);
      setAnnouncement('Dictation stopped');
      return;
    }
    const seq = ++dictation.current;
    setListening(true);
    setAnnouncement('Listening for dictation');
    Promise.resolve(latest.current.onDictate?.()).then(
      text => {
        if (seq !== dictation.current) return;
        setListening(false);
        if (text) {
          setDraft(d => (d.trim() ? `${d.trimEnd()} ${text}` : text));
          setAnnouncement('Dictation inserted');
        } else {
          setAnnouncement('Dictation stopped');
        }
        focusInput();
      },
      () => {
        if (seq === dictation.current) {
          setListening(false);
          setAnnouncement('Dictation unavailable');
        }
      }
    );
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
    if (e.key === 'Tab' && open) {
      setDismissed(true);
      closeMenus();
      return;
    }
    if (open && open !== 'effort' && list.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setActive((cursor + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length);
        return;
      }
      if (e.key === 'Home') {
        e.preventDefault();
        setActive(0);
        return;
      }
      if (e.key === 'End') {
        e.preventDefault();
        setActive(list.length - 1);
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (!e.repeat) pick(list[cursor]);
        return;
      }
    }
    if (e.key === 'Escape') {
      if (open) {
        e.preventDefault();
        e.stopPropagation();
        setDismissed(true);
        closeMenus();
      }
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!e.repeat) send();
    }
  };

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || !armed) return;
    setPressed(true);
  };
  const up = () => setPressed(false);

  const shellShadow = palette.isLightBg
    ? 'inset 0 0 0 1px color-mix(in srgb, var(--pb-ink) 12%, transparent), 0 1px 2px rgb(17 24 18 / 6%), 0 10px 28px -12px rgb(17 24 18 / 15%)'
    : 'inset 0 1px 0 rgb(255 255 255 / 9%), inset 0 0 0 1px color-mix(in srgb, var(--pb-ink) 11%, transparent), 0 1px 2px rgb(0 0 0 / 28%), 0 16px 38px -14px rgb(0 0 0 / 58%)';

  const menuShadow = palette.isLightBg
    ? 'inset 0 0 0 1px color-mix(in srgb, var(--pb-ink) 11%, transparent), 0 2px 6px rgb(17 24 18 / 6%), 0 12px 30px -10px rgb(17 24 18 / 16%)'
    : 'inset 0 1px 0 rgb(255 255 255 / 7%), inset 0 0 0 1px color-mix(in srgb, var(--pb-ink) 11%, transparent), 0 4px 12px rgb(0 0 0 / 32%), 0 18px 40px -12px rgb(0 0 0 / 62%)';

  return (
    <div
      ref={rootRef}
      onFocus={() => setFocused(true)}
      onBlur={e => {
        const next = e.relatedTarget as Node | null;
        if (next && e.currentTarget.contains(next)) return;
        setFocused(false);
        if (next && !menuPointerRef.current) {
          closeMenus();
          setDismissed(true);
        }
      }}
      className={`pb-shell group @container/prompt relative mx-auto [--pb-inner:clamp(4px,calc(var(--pb-radius)-10px),18px)] text-[14px] leading-[22px] [width:min(var(--pb-w),100%)] [color:var(--pb-ink)] ${className}`}
      data-busy={busy ? '' : undefined}
      data-glow={glowState}
      style={
        {
          '--pb-bg': background,
          '--pb-ink': color,
          '--pb-menu': menuBackground,
          '--pb-w': `${width}px`,
          '--pb-radius': `${radius}px`,
          '--pb-spark': sparkColor,
          '--pb-spark-ink': palette.sparkInk,
          '--pb-focus': palette.isLightBg ? 'color-mix(in srgb, var(--pb-spark) 48%, var(--pb-ink))' : 'var(--pb-spark)',
          '--pb-accent': palette.isLightBg
            ? 'color-mix(in srgb, var(--pb-spark) 48%, var(--pb-ink))'
            : 'color-mix(in srgb, var(--pb-spark) 68%, var(--pb-ink))',
          '--pb-fade': `${LIGHT_DURATION}ms cubic-bezier(0.32, 0, 0.18, 1)`,
          '--pb-fill':
            'linear-gradient(110deg, color-mix(in srgb, var(--pb-spark) 72%, #000), var(--pb-spark) 38%, color-mix(in srgb, var(--pb-spark) 65%, white) 56%, var(--pb-spark) 76%, color-mix(in srgb, var(--pb-spark) 68%, #000))',
          '--pb-shadow': shellShadow,
          '--pb-menu-shadow': menuShadow,
          '--pb-press': pressScale
        } as CSSProperties
      }
    >
      <style>{STYLE}</style>
      <span
        ref={probeRef}
        className="pointer-events-none absolute size-0 overflow-hidden opacity-0"
        style={{ color: 'var(--pb-spark)', backgroundColor: 'var(--pb-bg)' }}
        aria-hidden="true"
      />
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </span>

      {open ? (
        <div
          className="absolute inset-x-0 bottom-[calc(100%+10px)] z-[2] origin-bottom box-border overflow-auto [scrollbar-width:thin] max-h-[min(50dvh,calc(var(--pb-bounds,500px)-100%))] rounded-[18px] p-1.5 [box-shadow:var(--pb-menu-shadow)] [animation:prompt-bar-pop_180ms_cubic-bezier(0.23,1,0.32,1)_both] [background:var(--pb-menu)] data-[kind=model]:right-auto data-[kind=model]:w-[min(232px,100%)] data-[kind=model]:origin-bottom-left data-[kind=effort]:mx-auto data-[kind=effort]:w-[min(268px,100%)] data-[kind=effort]:px-3 data-[kind=effort]:pt-3 data-[kind=effort]:pb-1 motion-reduce:[animation:none]"
          key={open}
          ref={popupRef}
          id={menuId}
          role={open === 'effort' ? 'dialog' : list.length ? 'listbox' : 'status'}
          aria-label={
            open === 'at' ? 'Sources' : open === 'slash' ? 'Commands' : open === 'model' ? 'Models' : 'Effort'
          }
          data-kind={open}
          onPointerDown={() => {
            menuPointerRef.current = true;
          }}
        >
          {open === 'effort' ? (
            <>
              <div className="truncate text-center text-[15px] font-[550] leading-[21px] tracking-[-0.02em] [color:var(--pb-accent)] motion-safe:[transition:color_var(--pb-fade)] [&>span]:block motion-safe:[&>span]:[animation:prompt-bar-pop_150ms_cubic-bezier(0.23,1,0.32,1)_both]">
                <span key={level}>{level}</span>
              </div>
              <div
                className="group/track relative h-11 mt-1 cursor-pointer outline-none touch-none select-none [-webkit-tap-highlight-color:transparent]"
                role="slider"
                tabIndex={0}
                aria-label="Reasoning effort"
                aria-valuemin={0}
                aria-valuemax={efforts.length - 1}
                aria-valuenow={effortIndex}
                aria-valuetext={level}
                style={{ '--pb-position': `var(--pb-drag, ${fraction})` } as CSSProperties}
                onPointerDown={e => {
                  if (e.button !== 0 || !e.isPrimary) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  e.currentTarget.focus({ preventScroll: true });
                  effortFromPointer(e);
                }}
                onPointerMove={e => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) effortFromPointer(e);
                }}
                onLostPointerCapture={e => e.currentTarget.style.removeProperty('--pb-drag')}
                onKeyDown={onEffortKey}
              >
                <span className="absolute inset-y-2 inset-x-3.5 pointer-events-none before:absolute before:inset-y-0 before:-inset-x-3.5 before:rounded-full before:[background:color-mix(in_srgb,var(--pb-ink)_9%,transparent)] group-focus-visible/track:before:[outline:2px_solid_var(--pb-focus)] group-focus-visible/track:before:[outline-offset:2px] forced-colors:group-focus-visible/track:before:[outline-color:Highlight]">
                  <span className="absolute inset-y-0 -inset-x-3.5 rounded-full [background:color-mix(in_srgb,var(--pb-ink)_20%,transparent)] [clip-path:inset(0_calc((1-var(--pb-position))*(100%-28px))_0_0_round_14px)] motion-safe:[transition:clip-path_200ms_cubic-bezier(0.23,1,0.32,1)] group-active/track:transition-none">
                    <span
                      className="absolute inset-0 rounded-full [background:var(--pb-fill)] [background-size:160%_100%] opacity-0 data-[max]:opacity-100 motion-safe:[transition:opacity_var(--pb-fade)] motion-safe:[animation:prompt-bar-tide_3.4s_ease-in-out_infinite_alternate] motion-safe:[animation-play-state:paused] motion-safe:data-[max]:[animation-play-state:running]"
                      data-max={maxed ? '' : undefined}
                    />
                  </span>
                  {efforts.map((label, i) => (
                    <span
                      key={label}
                      className="absolute top-1/2 size-1 -mt-0.5 -ml-0.5 rounded-full [background:color-mix(in_srgb,var(--pb-ink)_30%,transparent)] data-[on]:[background:rgb(255_255_255/82%)] data-[on]:[box-shadow:0_0_0_1px_rgb(0_0_0/18%)]"
                      data-on={i <= effortIndex ? '' : undefined}
                      style={{ left: (100 * i) / Math.max(1, efforts.length - 1) + '%' }}
                    />
                  ))}
                  <span className="absolute top-1/2 [left:calc(100%*var(--pb-position))] size-[22px] -mt-[11px] -ml-[11px] rounded-full bg-white [box-shadow:0_1px_3px_rgb(0_0_0/18%),0_3px_8px_rgb(0_0_0/14%)] motion-safe:[transition:left_200ms_cubic-bezier(0.23,1,0.32,1)] group-active/track:transition-none" />
                </span>
              </div>
            </>
          ) : (
            <>
              <span
                ref={glowRef}
                className="pointer-events-none absolute inset-x-1.5 rounded-xl opacity-0 [background:color-mix(in_srgb,var(--pb-ink)_9%,transparent)] [transition:top_220ms_cubic-bezier(0.23,1,0.32,1),height_220ms_cubic-bezier(0.23,1,0.32,1),opacity_150ms_ease] motion-reduce:[transition:opacity_150ms_ease]"
                aria-hidden="true"
              />
              {list.map((row, i) => (
                <button
                  key={row.key}
                  ref={el => {
                    rowRefs.current[i] = el;
                  }}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  id={`${menuId}-${i}`}
                  aria-selected={i === cursor}
                  className="relative z-[1] flex box-border min-h-[38px] [@media(pointer:coarse)]:min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent px-3 py-1 text-left text-inherit outline-none focus-visible:[outline:2px_solid_var(--pb-focus)] focus-visible:-outline-offset-2 [font:inherit] [-webkit-tap-highlight-color:transparent] forced-colors:focus-visible:[outline-color:Highlight]"
                  onMouseDown={e => e.preventDefault()}
                  onPointerMove={e => {
                    if (e.pointerType === 'mouse') setActive(i);
                  }}
                  onClick={() => {
                    menuPointerRef.current = false;
                    pick(row);
                  }}
                >
                  {row.icon ? (
                    <span className="inline-flex w-5 flex-none justify-center [color:color-mix(in_srgb,var(--pb-ink)_72%,transparent)]">
                      {renderIcon(row.icon, 15)}
                    </span>
                  ) : null}
                  <span className="min-w-0 grow py-1 leading-[18px]">
                    <span className="block truncate text-[14px] font-medium" title={row.name}>{row.name}</span>
                    {row.description && (
                      <span className="block truncate text-[12px] [color:color-mix(in_srgb,var(--pb-ink)_72%,transparent)]" title={row.description}>
                        {row.description}
                      </span>
                    )}
                  </span>
                  {open === 'model' ? (
                    <>
                      {row.tag ? (
                        <span className="ml-auto flex-none text-[11px] [color:color-mix(in_srgb,var(--pb-ink)_65%,transparent)]">
                          {row.tag}
                        </span>
                      ) : (
                        <span className="ml-auto" />
                      )}
                      <span
                        className="inline-flex w-4 flex-none justify-center opacity-0 [color:var(--pb-accent)] data-[on]:opacity-100"
                        data-on={row.key === model?.key ? '' : undefined}
                      >
                        <HugeiconsIcon icon={Tick02Icon} size={13} strokeWidth={2.5} />
                      </span>
                    </>
                  ) : null}
                </button>
              ))}
              {list.length === 0 ? (
                <div className="truncate px-3 py-2 text-[13px] [color:color-mix(in_srgb,var(--pb-ink)_72%,transparent)]">
                  No matches for “{query}”
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      <div
        className="relative isolate flex cursor-text flex-col gap-[18px] px-2.5 pt-4 pb-2.5 [box-shadow:var(--pb-shadow)] has-[textarea:focus-visible]:[outline:2px_solid_var(--pb-focus)] has-[textarea:focus-visible]:[outline-offset:2px] forced-colors:has-[textarea:focus-visible]:[outline-color:Highlight] [background:var(--pb-bg)] [border-radius:var(--pb-radius)]"
        role="presentation"
        onPointerDown={e => {
          if (e.target === e.currentTarget || e.target === inputRef.current) closeMenus();
        }}
        onClick={e => {
          if (!(e.target as Element).closest('button, textarea, input, select, a')) focusInput();
        }}
      >
        <span className="pb-sheen" data-glow={glowState} aria-hidden="true" />
        <canvas
          ref={lightRef}
          width={1040}
          height={200}
          className="pb-wave absolute -z-10 w-full h-[100px] left-0 bottom-0 rounded-[inherit] [color:var(--pb-spark)] opacity-0 pointer-events-none motion-safe:[transition:opacity_var(--pb-fade)] data-[glow=soft]:opacity-[0.76] data-[glow=full]:opacity-100 [background:linear-gradient(transparent_54%,color-mix(in_srgb,var(--pb-spark)_18%,transparent))]"
          data-glow={glowState}
          data-on={wantsLight ? '' : undefined}
          data-still={sparkBoost <= 0 ? '' : undefined}
          aria-hidden="true"
        />
        {attachments.length > 0 ? (
          <div className="relative z-[1] flex flex-wrap gap-1.5">
            {attachments.map((file, i) => (
              <span
                key={`${file}-${i}`}
                className="inline-flex h-[26px] [@media(pointer:coarse)]:h-11 items-center gap-1.5 rounded-lg pr-1 [@media(pointer:coarse)]:pr-0 pl-2 text-[12px] [animation:prompt-bar-pop_200ms_cubic-bezier(0.23,1,0.32,1)_both] [background:color-mix(in_srgb,var(--pb-ink)_8%,transparent)] motion-reduce:[animation:none]"
              >
                <HugeiconsIcon icon={File02Icon} size={12} strokeWidth={2} />
                <span className="max-w-[144px] truncate">{file}</span>
                <button
                  type="button"
                  className="inline-grid h-[18px] w-[18px] [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11 cursor-pointer place-items-center rounded-[5px] border-0 bg-transparent p-0 text-inherit opacity-70 outline-none focus-visible:[outline:2px_solid_var(--pb-focus)] focus-visible:[outline-offset:1px] [transition:opacity_120ms_ease,background-color_120ms_ease] hover:opacity-100 hover:[background:color-mix(in_srgb,var(--pb-ink)_10%,transparent)] forced-colors:focus-visible:[outline-color:Highlight]"
                  aria-label={`Remove ${file}`}
                  onClick={() => {
                    setAttachments(a => a.filter((_, j) => j !== i));
                    setAnnouncement(`Removed ${file}`);
                    focusInput();
                  }}
                >
                  <HugeiconsIcon icon={Cancel01Icon} size={10} strokeWidth={2.5} />
                </button>
              </span>
            ))}
          </div>
        ) : null}

        <textarea
          ref={inputRef}
          className="relative z-[1] block box-border w-full resize-none border-0 bg-transparent px-2 py-0 text-[15px] tracking-[-0.015em] leading-[22px] text-inherit outline-none [font-family:inherit] [overflow-wrap:anywhere] placeholder:[color:color-mix(in_srgb,var(--pb-ink)_58%,transparent)] [@media(pointer:coarse)]:text-[16px]"
          rows={1}
          value={draft}
          placeholder={listening ? 'Listening…' : placeholder}
          aria-label="Command"
          maxLength={4000}
          aria-autocomplete="list"
          aria-description={open && list.length
            ? 'Use arrow keys to navigate, Enter to choose, Escape to dismiss.'
            : 'Enter to send. Shift and Enter for a new line. Type / for tools or @ for sources.'}
          aria-controls={open ? menuId : undefined}
          aria-activedescendant={open && open !== 'effort' && list.length ? `${menuId}-${cursor}` : undefined}
          onChange={e => {
            setDraft(e.target.value);
            if (!reduce && sparkBoost > 0 && (glowMode !== 'max' || maxed)) {
              charge.current = Math.min(1.6, charge.current + 0.36 * sparkBoost);
            }
            setDismissed(e.target.selectionEnd !== e.target.value.length);
            closeMenus();
            setActive(0);
          }}
          onSelect={e => {
            const el = e.currentTarget;
            if (token && (el.selectionEnd !== draft.length || el.selectionStart !== el.selectionEnd)) {
              setDismissed(true);
            }
          }}
          onKeyDown={onKeyDown}
        />

        <div className="relative z-[1] flex items-center gap-1.5 @max-[328px]/prompt:flex-wrap @max-[328px]/prompt:gap-1">
          <button
            type="button"
            className="inline-grid size-9 flex-none [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11 @max-[328px]/prompt:size-[34px] motion-safe:[&>svg]:transition-transform data-[on]:[&>svg]:[transform:rotate(45deg)] [&:not(:hover):not([data-on])]:[background:color-mix(in_srgb,var(--pb-ink)_7%,transparent)] focus-visible:[outline:2px_solid_var(--pb-focus)] focus-visible:[outline-offset:2px] forced-colors:focus-visible:[outline-color:Highlight] cursor-pointer touch-manipulation place-items-center rounded-[var(--pb-inner)] border-0 bg-transparent p-0 outline-none select-none [color:color-mix(in_srgb,var(--pb-ink)_78%,transparent)] [font:inherit] [-webkit-tap-highlight-color:transparent] [transition:background-color_150ms_ease,color_150ms_ease,transform_160ms_cubic-bezier(0.23,1,0.32,1)] active:[transform:scale(0.94)] data-[on]:[background:color-mix(in_srgb,var(--pb-ink)_10%,transparent)] data-[on]:[color:var(--pb-ink)] motion-reduce:active:[transform:none] [@media(hover:hover)_and_(pointer:fine)]:hover:[background:color-mix(in_srgb,var(--pb-ink)_10%,transparent)] [@media(hover:hover)_and_(pointer:fine)]:hover:[color:var(--pb-ink)]"
            aria-label="Add files and sources"
            title="Add files and sources"
            aria-controls={plusOpen ? menuId : undefined}
            aria-haspopup="listbox"
            aria-expanded={plusOpen}
            data-on={plusOpen ? '' : undefined}
            onMouseDown={e => e.preventDefault()}
            onClick={() => {
              setDismissed(true);
              setModelOpen(false);
              setEffortOpen(false);
              setActive(0);
              setPlusOpen(v => !v);
              focusInput();
            }}
          >
            <HugeiconsIcon icon={PlusSignIcon} size={20} strokeWidth={2} />
          </button>
          {models.length > 0 && model ? (
            <button
              type="button"
              className="inline-flex h-9 min-w-0 cursor-pointer [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11 @max-[328px]/prompt:h-[34px] @max-[328px]/prompt:gap-1 @max-[328px]/prompt:px-1.5 [&>span]:truncate [&>svg]:shrink-0 focus-visible:[outline:2px_solid_var(--pb-focus)] focus-visible:[outline-offset:2px] forced-colors:focus-visible:[outline-color:Highlight] touch-manipulation items-center gap-1.5 rounded-[var(--pb-inner)] border-0 bg-transparent px-[9px] text-[13px] tracking-[-0.015em] font-medium outline-none select-none [color:color-mix(in_srgb,var(--pb-ink)_86%,transparent)] [font-family:inherit] [-webkit-tap-highlight-color:transparent] motion-safe:[transition:background-color_150ms_ease,color_150ms_ease] data-[on]:[background:color-mix(in_srgb,var(--pb-ink)_10%,transparent)] data-[on]:[color:var(--pb-ink)] [@media(hover:hover)_and_(pointer:fine)]:hover:[background:color-mix(in_srgb,var(--pb-ink)_10%,transparent)] [@media(hover:hover)_and_(pointer:fine)]:hover:[color:var(--pb-ink)] motion-safe:[&>svg]:transition-transform [&[aria-haspopup=listbox]>svg]:opacity-70 data-[on]:[&[aria-haspopup=listbox]>svg]:[transform:rotate(180deg)]"
              aria-label="Choose model"
              aria-description={model.name}
              title={model.name}
              aria-haspopup="listbox"
              aria-expanded={modelOpen}
              data-on={modelOpen ? '' : undefined}
              onMouseDown={e => e.preventDefault()}
              onClick={() => {
                setDismissed(true);
                setPlusOpen(false);
                setEffortOpen(false);
                setActive(Math.max(0, models.indexOf(model)));
                setModelOpen(v => !v);
                focusInput();
              }}
            >
              <span>{model.name}</span>
              <HugeiconsIcon icon={ArrowDown01Icon} size={14} strokeWidth={2} />
            </button>
          ) : null}
          {efforts.length > 0 ? (
            <button
              type="button"
              className="inline-flex h-9 min-w-0 cursor-pointer [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11 @max-[328px]/prompt:h-[34px] @max-[328px]/prompt:gap-1 @max-[328px]/prompt:px-1.5 [&>span]:truncate [&>svg]:shrink-0 focus-visible:[outline:2px_solid_var(--pb-focus)] focus-visible:[outline-offset:2px] forced-colors:focus-visible:[outline-color:Highlight] touch-manipulation items-center gap-1.5 rounded-[var(--pb-inner)] border-0 bg-transparent px-[9px] text-[13px] tracking-[-0.015em] font-medium outline-none select-none [color:color-mix(in_srgb,var(--pb-ink)_86%,transparent)] [font-family:inherit] [-webkit-tap-highlight-color:transparent] motion-safe:[transition:background-color_var(--pb-fade),color_var(--pb-fade)] data-[on]:[background:color-mix(in_srgb,var(--pb-ink)_10%,transparent)] data-[on]:[color:var(--pb-ink)] [@media(hover:hover)_and_(pointer:fine)]:hover:[background:color-mix(in_srgb,var(--pb-ink)_10%,transparent)] [@media(hover:hover)_and_(pointer:fine)]:hover:[color:var(--pb-ink)] [&[aria-haspopup=dialog]]:min-w-[54px] justify-center [&[aria-haspopup=dialog][data-max]]:[color:var(--pb-accent)] [&[aria-haspopup=dialog][data-max]]:bg-transparent [&[aria-haspopup=dialog][data-max]]:[text-shadow:0_1px_4px_var(--pb-bg)]"
              aria-label="Choose effort"
              aria-description={level}
              data-max={maxed ? '' : undefined}
              aria-haspopup="dialog"
              aria-expanded={effortOpen}
              aria-controls={effortOpen ? menuId : undefined}
              data-on={effortOpen ? '' : undefined}
              onClick={() => {
                setDismissed(true);
                setPlusOpen(false);
                setModelOpen(false);
                setEffortOpen(v => !v);
                if (effortOpen) focusInput();
              }}
            >
              <span>{level}</span>
            </button>
          ) : null}
          {toolbar}
          <span className="flex-auto" />
          {onDictate ? (
            <button
              type="button"
              className="inline-grid size-9 flex-none [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11 @max-[328px]/prompt:size-[34px] focus-visible:[outline:2px_solid_var(--pb-focus)] focus-visible:[outline-offset:2px] forced-colors:focus-visible:[outline-color:Highlight] cursor-pointer touch-manipulation place-items-center rounded-[var(--pb-inner)] border-0 bg-transparent p-0 outline-none select-none [color:color-mix(in_srgb,var(--pb-ink)_78%,transparent)] [font:inherit] [-webkit-tap-highlight-color:transparent] [transition:background-color_150ms_ease,color_150ms_ease,transform_160ms_cubic-bezier(0.23,1,0.32,1)] active:[transform:scale(0.94)] data-[on]:[background:color-mix(in_srgb,var(--pb-spark)_20%,transparent)] data-[on]:[color:var(--pb-accent)] motion-reduce:active:[transform:none] [@media(hover:hover)_and_(pointer:fine)]:hover:[background:color-mix(in_srgb,var(--pb-ink)_10%,transparent)] [@media(hover:hover)_and_(pointer:fine)]:hover:[color:var(--pb-ink)]"
              aria-label={listening ? 'Stop dictation' : 'Dictate'}
              aria-pressed={listening}
              data-on={listening ? '' : undefined}
              onMouseDown={e => e.preventDefault()}
              onClick={toggleListen}
            >
              {listening ? (
                <span
                  className="flex h-3.5 items-center gap-[2.5px] [&>i]:block [&>i]:h-full [&>i]:w-[2.5px] [&>i]:origin-center [&>i]:rounded-full [&>i]:bg-current motion-safe:[&>i]:[animation:prompt-bar-eq_900ms_ease-in-out_infinite] [&>i:nth-child(2)]:[animation-delay:150ms] [&>i:nth-child(3)]:[animation-delay:300ms]"
                  aria-hidden="true"
                >
                  <i />
                  <i />
                  <i />
                </span>
              ) : (
                <HugeiconsIcon icon={Mic01Icon} size={19} strokeWidth={2} />
              )}
            </button>
          ) : null}
          <button
            type="button"
            className={`relative inline-grid size-9 flex-none [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11 @max-[328px]/prompt:size-[34px] focus-visible:[outline:2px_solid_var(--pb-focus)] focus-visible:[outline-offset:2px] forced-colors:focus-visible:[outline-color:Highlight] cursor-pointer touch-manipulation place-items-center rounded-[var(--pb-inner)] border-0 p-0 outline-none select-none [background:color-mix(in_srgb,var(--pb-ink)_10%,var(--pb-bg))] [color:color-mix(in_srgb,var(--pb-ink)_48%,var(--pb-bg))] [font:inherit] [-webkit-tap-highlight-color:transparent] motion-safe:[transition:background-color_200ms_ease,color_200ms_ease,box-shadow_200ms_ease,transform_160ms_cubic-bezier(0.23,1,0.32,1)] disabled:cursor-default data-[armed]:[background:var(--pb-spark)] data-[armed]:[color:var(--pb-spark-ink)] data-[armed]:[box-shadow:0_2px_12px_-2px_color-mix(in_srgb,var(--pb-spark)_52%,transparent)] data-[pressed]:[transform:scale(var(--pb-press))] motion-reduce:data-[pressed]:[transform:none] ${busy ? 'pb-send-busy' : ''}`}
            disabled={!armed}
            aria-label={busy ? 'Stop' : 'Run command'}
            title={busy ? 'Stop' : 'Run command (Enter)'}
            data-armed={armed ? '' : undefined}
            data-pressed={pressed ? '' : undefined}
            data-busy={busy ? '' : undefined}
            onMouseDown={e => e.preventDefault()}
            onPointerDown={down}
            onPointerUp={up}
            onPointerCancel={up}
            onPointerLeave={up}
            onClick={() => {
              if (busy) latest.current.onStop?.();
              else send();
            }}
          >
            <SendGlyph busy={busy} morphDuration={morphDuration} squash={squash} tilt={tilt} />
          </button>
        </div>
      </div>
    </div>
  );
};

export default PromptBar;
