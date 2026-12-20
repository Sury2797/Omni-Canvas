"use client";
import {
  Component,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type ComponentType,
} from "react";
import { effects, type Effect } from "../lib/effects";
import { loaders } from "./effects";
import { InteractiveBit } from "./InteractiveBit";
import { controlTypes } from "../lib/program";
import { FieldCaption } from "./ContextIcon";

class Guard extends Component<{ fallback: ReactNode; children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
function Slot({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback: ReactNode;
}) {
  return (
    <Guard fallback={fallback}>
      <Suspense fallback={fallback}>{children}</Suspense>
    </Guard>
  );
}
export function Treatment({ name, text }: { name: Effect; text: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [enabled, set] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const query = matchMedia(
      "(prefers-reduced-motion: reduce), (forced-colors: active)",
    );
    const io = new IntersectionObserver(([entry]) =>
      set(entry.isIntersecting && !query.matches),
    );
    const observe = () => {
      io.disconnect();
      io.observe(el);
    };
    observe();
    query.addEventListener("change", observe);
    return () => {
      io.disconnect();
      query.removeEventListener("change", observe);
    };
  }, []);
  const kind = effects[name];
  const View = loaders[name] as ComponentType<Record<string, unknown>>;
  const props =
    kind === "art"
      ? {
          text,
          container: ref,
          containerRef: ref,
          contained: true,
          hideCursor: false,
          hideDefaultCursor: false,
          ...(name === "TargetCursor"
            ? { targetSelector: ".cursor-target" }
            : {}),
          fixed: false,
          enableWebcam: false,
          enableGyro: false,
          maxDevicePixelRatio: 1,
          dpr: 1,
        }
      : kind === "children"
        ? { children: text }
        : kind === "list"
          ? { texts: text.split("|") }
          : name === "CurvedLoop"
            ? { marqueeText: text }
            : name === "TrueFocus"
              ? { sentence: text }
              : name === "PixelSwap" || name === "PixelTransition"
                ? {
                    firstContent: text.split("|")[0],
                    secondContent: text.split("|")[1] || text,
                  }
                : { text };
  return (
    <div ref={ref} className={"treatment " + kind} data-treatment={name}>
      {["typeface", "media", "deck", "action"].includes(kind) &&
      process.env.NEXT_PUBLIC_OMNI_BITS !== "off" ? (
        <Slot fallback={text}>
          <InteractiveBit name={name} text={text} active={enabled} />
        </Slot>
      ) : enabled && process.env.NEXT_PUBLIC_OMNI_BITS !== "off" ? (
        <Slot fallback={text}>
          <div aria-hidden="true" className="treatment-inner">
            <View {...props} />
            {name === "TargetCursor" && (
              <div
                className="cursor-target"
                style={{ position: "absolute", inset: "15% 18%" }}
              />
            )}
          </div>
          <span className={kind === "art" ? "treatment-label" : "sr-only"}>
            {text}
          </span>
        </Slot>
      ) : (
        text
      )}
    </div>
  );
}
export function ControlBit({
  name,
  options,
  label,
  value,
  change,
  fallback,
}: {
  name: keyof typeof controlTypes;
  options: string;
  label: string;
  value: string;
  change: (s: string) => void;
  fallback: ReactNode;
}) {
  if (process.env.NEXT_PUBLIC_OMNI_BITS === "off") return <>{fallback}</>;
  const C = loaders[name] as ComponentType<Record<string, unknown>>;
  const choices = options.split("|").filter(Boolean);
  const props =
    name === "BellToggle"
      ? {
          pressed: value === "Yes",
          offLabel: label,
          onLabel: label,
          onChange: (v: boolean) => change(v ? "Yes" : ""),
        }
      : name === "OptionWheel"
        ? {
            items: choices,
            defaultSelected: Math.max(0, choices.indexOf(value)),
            onChange: (_: number, item: string) => change(item),
          }
        : name === "AgentRelay"
          ? {
              agents: choices.map((name) => ({ name, id: name })),
              value,
              onChange: change,
              label,
            }
          : name === "TimeWheel"
            ? {
                value: value || "00:00",
                format: "24h",
                ariaLabel: label,
                onChange: change,
              }
            : name === "MentionDeck"
              ? {
                  items: choices.map((name) => ({
                    id: name,
                    name,
                    type: "document",
                  })),
                  value: value ? value.split("|") : [],
                  ariaLabel: label,
                  onChange: (ids: string[]) => change(ids.join("|")),
                }
              : name === "GhostComplete"
                ? {
                    value,
                    onChange: change,
                    suggestions: choices,
                    placeholder: label,
                    ariaLabel: label,
                  }
                : name === "ChapterRail"
                  ? {
                      duration: 100,
                      chapters: [{ title: label, start: 0 }],
                      value: Number(value) || 0,
                      onChange: (n: number) => change(String(n)),
                      ariaLabel: label,
                    }
                  : name === "TrimRange"
                    ? {
                        duration: 100,
                        samples: Array(48).fill(0.5),
                        value: value ? value.split("-").map(Number) : [0, 100],
                        onChange: (v: number[]) => change(v.join("-")),
                        ariaLabel: label,
                      }
                    : name === "GlideSelect"
                      ? {
                          options: options.split("|"),
                          value,
                          onChange: change,
                        }
                      : name === "RubberSegment" || name === "JellyRadio"
                        ? { items: options.split("|"), value, onChange: change }
                        : name === "PulseHeart"
                          ? {
                              liked: value === "Yes",
                              showCount: false,
                              onChange: (v: boolean) => change(v ? "Yes" : ""),
                            }
                          : name === "SpringCheck" || name === "SquishSwitch"
                            ? {
                                checked: value === "Yes",
                                label,
                                onChange: (v: boolean) =>
                                  change(v ? "Yes" : ""),
                              }
                            : name === "CodeSlots" || name === "CurvedInput"
                              ? { value, onChange: change, ariaLabel: label }
                              : {
                                  value: Number(value) || 0,
                                  onChange: (n: number) => change(String(n)),
                                  ...(name === "SloshGauge"
                                    ? { interactive: true }
                                    : {}),
                                };
  return (
    <Slot fallback={fallback}>
      <div data-control={name} className="bit-control">
        {!["SpringCheck", "SquishSwitch"].includes(name) && (
          <span className="text-[13px] font-medium text-[var(--muted)]">
            <FieldCaption label={label} kind={controlTypes[name]} />
          </span>
        )}
        <C {...props} />
        {["ChapterRail", "OptionWheel", "TimeWheel", "TrimRange"].includes(
          name,
        ) && (
          <small role="status" className="tabular-nums">
            {value || "No value selected"}
          </small>
        )}
      </div>
    </Slot>
  );
}
