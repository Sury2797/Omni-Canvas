"use client";
import {product} from "../lib/air";
import { useMemo, useState, lazy, type ComponentType } from "react";
import { effects, type Effect } from "../lib/effects";
import { loaders } from "./effects";
import { FileText, Copy, Download, Volume2 } from "lucide-react";
import { MediaBit } from "./MediaBit";
const StackItem = lazy(() =>
  import("./bits/ScrollStack").then((m) => ({ default: m.ScrollStackItem })),
);
const accent = "var(--link)";

function saveText(text: string) {
  const a = document.createElement("a");
  const url = URL.createObjectURL(
    new Blob([text], { type: "text/plain;charset=utf-8" }),
  );
  a.href = url;
  a.download = product+"-note.txt";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function Actions({
  name,
  View,
  text,
}: {
  name: Effect;
  View: ComponentType<Record<string, unknown>>;
  text: string;
}) {
  const [message, say] = useState(""),
    [removed, remove] = useState(false);
  const download = () => {
    saveText(text);
    say("Download requested");
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      say("Copied");
    } catch {
      say("Copy unavailable. Select the text above.");
    }
  };
  const listen = () => {
    if (!("speechSynthesis" in window)) {
      say("Speech unavailable");
      return;
    }
    const voice = speechSynthesis.getVoices().find((v) => v.localService);
    if (!voice) {
      say("No local voice available");
      return;
    }
    const audio = new SpeechSynthesisUtterance(text);
    audio.voice = voice;
    audio.onend = () => say("Finished reading");
    audio.onerror = () => say("Playback stopped");
    speechSynthesis.speak(audio);
    say("Reading aloud");
  };
  const actions = [
    { label: "Copy", icon: <Copy />, onClick: () => void copy() },
    { label: "Download", icon: <Download />, onClick: download },
    { label: "Read aloud", icon: <Volume2 />, onClick: listen },
  ].map((a, i) => ({
    ...a,
    id: String(i),
    value: String(i),
    title: a.label,
    text: a.label,
    ariaLabel: a.label,
    href: "#action-" + i,
    link: "#action-" + i,
  }));
  function choose(i: number | string) {
    actions[Number(i)]?.onClick();
  }
  const props = () => {
    switch (name) {
      case "SpecularButton":
        return { children: "Download text", type: "button", onClick: download };
      case "AgentGate":
        return {
          title: "Download this note?",
          description: "Save a text file on this device.",
          showScope: false,
          onDecision: (d: string) =>
            d === "allow" ? download() : say("Download declined"),
        };
      case "DodgeField":
        return {
          children: "Catch to copy",
          notice: "Catch the button to copy the note",
          taunts: ["Try again", "Almost", "One more"],
          onCatch: copy,
          patience: 2,
        };
      case "FoldSend":
        return {
          label: "Copy text",
          pendingLabel: "Copying",
          successLabel: "Copied",
          onSend: () => navigator.clipboard.writeText(text),
        };
      case "FuseButton":
        return {
          label: "Hide text",
          doneLabel: "Hidden",
          onCommit: () => remove(true),
          onUndo: () => remove(false),
        };
      case "HoldButton":
        return {
          children: "Hold to download",
          doneLabel: "Download requested",
          onHold: download,
          fillColor: "var(--action)",
        };
      case "Shredder":
        return {
          items: [{ id: "text" }],
          height: 180,
          width: 275,
          loop: false,
          autoFeed: false,
          autoAnimate: false,
          renderItem: () => <div className="paper">{text}</div>,
          onShred: () => remove(true),
        };
      case "SlideCommit":
        return {
          label: "Slide to download",
          doneLabel: "Download requested",
          errorLabel: "Download unavailable",
          onConfirm: download,
        };
      case "SlingButton":
        return {
          children: <Copy />,
          ariaLabel: "Copy text",
          tapSends: true,
          onSend: copy,
        };
      case "SwipeRow":
        return {
          children: "Swipe for actions",
          actions: actions.slice(0, 2).map((a, i) => ({
            id: String(i),
            label: a.label,
            icon: a.icon,
            onSelect: a.onClick,
          })),
          fullSwipe: false,
        };
      case "VoicePill":
        return {
          reactive: "mic",
          ariaLabel: "Check microphone level locally",
          onStart: () => say("Local microphone level only"),
          onStop: ({ reason }: { reason: string }) =>
            say(
              reason === "mic-denied"
                ? "Microphone unavailable"
                : "Microphone off",
            ),
        };
      case "Dock":
      case "GlassIcons":
        return {
          items: actions,
          position: "bottom",
          columns: 3,
          size: 52,
          theme: "dark",
        };
      case "GooeyNav":
        return {
          items: [
            { label: "Note" },
            ...actions.map(({ label }) => ({ label })),
          ],
          activeIndex: 0,
          onChange: (i: number) => {
            if (i) choose(i - 1);
          },
        };
      case "MagicBento":
        return {
          items: actions.map(({ title, icon, onClick }) => ({
            title,
            icon,
            onClick,
          })),
          columns: 3,
          rowHeight: 106,
          gap: 5,
        };
      case "BranchedMenu":
        return { items: actions, onSelect: choose };
      case "FolderFloat":
        return {
          items: actions,
          label: "Note actions",
          trigger: "click",
          onSelect: choose,
        };
      case "LineSidebar":
        return { items: actions.map((a) => a.label), onItemClick: choose };
      case "FlowingMenu":
        return {
          items: actions.map(({ text }) => ({ text })),
          onItemClick: (_: unknown, i: number) => choose(i),
        };
      case "CardNav":
        return {
          logo: "/icon.svg",
          logoAlt: product,
          items: [{ label: "Note actions", links: actions }],
          cta: null,
          defaultOpen: true,
        };
      case "StaggeredMenu":
        return {
          items: actions,
          isFixed: false,
          logoUrl: "/icon.svg",
          displaySocials: false,
          accentColor: accent,
        };
      case "BubbleMenu":
        return { items: actions, logo: <FileText />, useFixedPosition: false };
      case "PillNav":
        return {
          items: actions,
          logoAlt: product,
          logo: "/icon.svg",
          collapse: false,
        };
      default:
        throw Error("Unregistered note action");
    }
  };
  return (
    <div
      className="note-actions"
      onClickCapture={(e) => {
        const a = (e.target as Element).closest("a");
        if (!a) return;
        e.preventDefault();
        e.stopPropagation();
        const action = a.getAttribute("href")?.match(/^#action-(\d)$/);
        if (action) choose(action[1]);
      }}
    >
      {!removed && <p>{text}</p>}
      {removed ? (
        <button type="button" onClick={() => remove(false)}>
          Restore text
        </button>
      ) : (
        <View {...props()} />
      )}
      {name === "VoicePill" && (
        <small className="status-chip" data-tone="muted">
          Local microphone level · no recording
        </small>
      )}
      <small
        role="status"
        aria-live="polite"
        className={message ? "text-[var(--muted)]" : "sr-only"}
      >
        {message}
      </small>
    </div>
  );
}

export function InteractiveBit({
  name,
  text,
  active,
}: {
  name: Effect;
  text: string;
  active: boolean;
}) {
  const View = loaders[name] as ComponentType<Record<string, unknown>>;
  const labels = useMemo(
    () =>
      text
        .split("|")
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 10),
    [text],
  );
  const [result, update] = useState("");
  const kind = effects[name];
  const first = labels[0] || text;
  const cards = labels.map((title, i) => (
    <div className="paper" key={i}>
      {title}
    </div>
  ));
  function content() {
    if (kind === "media")
      return (
        <MediaBit
          name={name}
          labels={labels.length ? labels : [text]}
          View={View}
          active={active}
        />
      );
    if (!active)
      return (
        <div className="flex flex-wrap items-center justify-center gap-3 px-2 text-[var(--ink)]">
          <span>{text}</span>
          <button type="button" onClick={() => saveText(text)}>
            Download text
          </button>
        </div>
      );
    switch (name) {
      case "CountUp": {
        const match = text.match(/-?\d+(?:\.\d+)?/);
        return match ? (
          <View
            to={Number(match[0])}
            decimals={Math.min(6, match[0].split(".")[1]?.length || 0)}
            prefix={text.slice(0, match.index)}
            suffix={text.slice(match.index! + match[0].length)}
          />
        ) : (
          <span>
            {text} · <View to={text.length} /> characters
          </span>
        );
      }
      case "VariableProximity":
        return (
          <View
            label={text}
            fromFontVariationSettings="'wght' 400"
            toFontVariationSettings="'wght' 850"
            toColor={accent}
          />
        );
      case "TextPressure":
      case "MetallicPaint":
        return (
          <View text={text} fontFamily="Geist Variable" fontUrl="" dpr={1} />
        );
      case "StarBorder":
        return (
          <View as="div" color={accent}>
            {text}
          </View>
        );
      case "GlassSurface":
        return (
          <View width="95%" height={110}>
            {text}
          </View>
        );
      case "GradualBlur":
        return (
          <div style={{ height: 170, overflow: "auto" }}>
            <p style={{ paddingBlock: 64 }}>{text}</p>
            <View target="parent" height="35px" />
          </div>
        );
      case "LogoLoop":
        return (
          <View
            logos={labels.map((node) => ({ node }))}
            ariaLabel={text}
            logoHeight={22}
          />
        );
      case "Carousel":
        return (
          <View
            items={labels.map((title, id) => ({ title, id }))}
            baseWidth={270}
            autoplay={false}
          />
        );
      case "ScrollStack":
        return (
          <View useWindowScroll={false}>
            {cards.map((c, i) => (
              <StackItem key={i}>{c}</StackItem>
            ))}
          </View>
        );
      case "Stepper":
        return (
          <View
            completedContent={<p>Reviewed {labels.length} steps</p>}
            accentColor={accent}
          >
            {cards}
          </View>
        );
      case "FlipCard":
        return (
          <View
            front={first}
            back={
              labels[1] || (
                <button type="button" onClick={() => saveText(text)}>
                  Download text
                </button>
              )
            }
            width={270}
            height={146}
          />
        );
      case "ReflectiveCard":
        return (
          <View
            name={first}
            role={labels[1] || "Canvas note"}
            badge={product}
            status="Local"
            idLabel="Characters"
            idValue={String(text.length)}
            webcam={false}
            height={195}
            width={284}
          />
        );
      case "ActivityRibbon":
        return (
          <View
            label="Characters by section"
            unit="characters"
            data={labels.map((label) => ({ label, value: label.length }))}
          />
        );
      case "KeyReveal":
        return <View value={text} label="Note" copyable />;
      case "RewriteDiff":
        return (
          <div className="flex w-full flex-col items-center gap-3">
            <View
              original={first}
              suggestion={labels[1] || first.replace(/\s+/g, " ").trim()}
              title="Review wording"
              onChange={(s: string) => update(s)}
            />
            <button type="button" onClick={() => saveText(result || first)}>
              Download revision
            </button>
          </div>
        );
      case "TearTicket":
        return (
          <View
            stub="Copy"
            onTear={() => update(first)}
            width={300}
            height={142}
          >
            {first}
          </View>
        );
      case "SourceStack":
        return (
          <View
            sources={labels.map((title, i) => ({
              title,
              href: "#section-" + i,
              publisher: product+" · local note",
              excerpt: title,
            }))}
            label="Note references"
            newTab={false}
            onSourceChange={(i: number) => update(labels[i])}
          />
        );
      case "ModelViewer":
        return (
          <div className="flex w-full flex-col items-center gap-2">
            <View
              url="/omni.obj"
              environment="none"
              height="235px"
              width="100%"
            />
            <a
              download
              href="/omni.obj"
              className="text-[13px] font-medium underline underline-offset-4"
              style={{ color: "var(--link)" }}
            >
              Download {product} knot · OBJ
            </a>
          </div>
        );
      default:
        return <Actions name={name} View={View} text={text} />;
    }
  }
  return (
    <div
      data-active={active ? "ready" : "still"}
      className="treatment-inner interactive"
      onClick={(e) => {
        const a = (e.target as Element).closest("a");
        if (name === "SourceStack" && a) {
          e.preventDefault();
          update(labels[Number(a.hash.slice(9))] || first);
        }
      }}
    >
      {content()}
      {result && name !== "RewriteDiff" && (
        <div
          role="status"
          aria-live="polite"
          className="row wrap mt-2 justify-center gap-2 text-[var(--ink)]"
        >
          <span className="text-[13px]">{result}</span>
          <button type="button" onClick={() => saveText(result)}>
            Download
          </button>
        </div>
      )}
    </div>
  );
}
