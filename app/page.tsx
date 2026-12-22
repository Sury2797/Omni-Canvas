"use client";
import { AirScope } from "../components/Air";
import { AirIcon, FieldCaption } from "../components/ContextIcon";
import { contextIcon } from "../lib/context-icon";
import { InfinityMark, type Phase } from "../components/InfinityMark";
import { product, air } from "../lib/air";
import {
  Suspense,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useState,
  useRef,
  type PointerEvent as Point,
} from "react";
import {
  Mail,
  Globe,
  Plus,
  Minus,
  Hand,
  MousePointerClick as MousePointer2,
  Maximize,
  Scan as Focus,
  Undo as Undo2,
  Redo as Redo2,
  Activity,
  FolderOpenDot as FolderOpen,
  Settings as Settings2,
  Sun,
  Moon,
  SquarePen,
  Table2,
  FileInput,
  Headphones,
  Search,
  Boxes,
  Calculator,
  ChevronDown,
  ChevronRight,
  X,
  Check,
  MessageCircleMore as MessageCircle,
  GripVertical,
  Copy,
  Layers3 as Layers,
  Lock,
  Unlock,
  PanelsTopLeft as PanelTop,
  Workflow,
  Presentation as MonitorPlay,
  Pin,
  Paperclip,
  Image as Photo,
  Code2,
  ListChecks,
  FileStack,
  BriefcaseBusiness,
  Plug,
  LayoutGrid,
  Ellipsis,
  Download,
  ClipboardList,
  Trash2,
} from "lucide-react";
import {
  calculate,
  isDirectToolRequest,
  commandText,
  needsGoal,
  route,
  shouldGenerate,
  refersToSelection,
  isCreation,
} from "../lib/local";
import { jsonForm } from "../lib/structured";
import PromptBar from "../components/bits/PromptBar";
import StatusMark from "../components/bits/StatusMark";
import LatticeLoader from "../components/bits/LatticeLoader";
import WarmTooltip, { WarmTooltipGroup } from "../components/bits/WarmTooltip";
import ThoughtLine from "../components/bits/ThoughtLine";
const ContextMeter = dynamic(() => import("../components/bits/ContextMeter"));
const SignalOrb = dynamic(() => import("../components/bits/SignalOrb"), {
  ssr: false,
});
const SwipeToast = dynamic(() => import("../components/bits/SwipeToast"));
const SquishSwitch = dynamic(() => import("../components/bits/SquishSwitch"));
const Counter = dynamic(() => import("../components/bits/Counter"));
const SpecularButton = dynamic(
  () => import("../components/bits/SpecularButton"),
  { ssr: false },
);
import {
  active,
  selected,
  tab,
  makeItem,
  loadProject,
  saveProject,
  uid,
  limits,
  download,
  type Kind,
  type Item,
  type Project,
  type Tab,
  type Data,
} from "../lib/workspace";
import Tools, { Answer } from "../components/Tools";
import dynamic from "next/dynamic";
import {
  sources as publicSources,
  lookupCommands,
  lookupQuestion,
  relatedLookup,
} from "../lib/lookup";
import { sourceMarker } from "../lib/local";
import { youtubeId } from "../lib/roomMedia";
import { designedField, designProgram, requestedEffect } from "../lib/program";
import {
  previewProgram,
  streamingText,
  readPending,
  storePending,
  resumeAnswers,
  type PendingAnswers,
} from "../lib/draft";
const Artifacts = dynamic(() => import("../components/Artifacts"), {
  ssr: false,
});
const DraftFields = dynamic(() =>
  import("../components/Form").then((m) => m.DraftFields),
);
import { Recovery } from "../components/Recovery";
import {
  privateCopy,
  duplicateTab,
  restoreViews,
  projectExport,
} from "../lib/copy";
import { Button } from "../components/Button";
import { hydrateLegacyForms } from "../lib/legacyForms";
import {
  validateGeneration,
  validateGridEdit,
  compatibleValues,
  planEdit,
  readProgram,
  cleanAnswers,
  encode,
  field,
} from "../lib/program";
import {
  makeBoard,
  boardCommand,
  parseCSV,
  type BoardData,
} from "../lib/board";

const panelIcons = {
  help: "panel-top",
  settings: "settings-2",
  tabs: "panel-top",
  model: "cpu",
  objects: "layers",
  artifacts: "folder-open",
  activity: "activity",
  share: "share-2",
  item: "sliders-horizontal",
};
const icons = {
  mail: Mail,
  pages: Globe,
  note: SquarePen,
  checklist: ListChecks,
  form: FileInput,
  responses: ClipboardList,
  table: Table2,
  inventory: Boxes,
  room: Headphones,
  calculator: Calculator,
  jobs: BriefcaseBusiness,
  research: Search,
  monid: Plug,
  files: FileStack,
  developer: Code2,
  scene: Boxes,
  studio: Photo,
  chart: Activity,
  remote: MonitorPlay,
  generated: LayoutGrid,
};
function ItemGlyph({ item }: { item: Item }) {
  if (item.kind === "generated")
    return <AirIcon name={contextIcon(item.title, "generated")} />;
  const Icon = icons[item.kind] ?? LayoutGrid;
  return <Icon aria-hidden="true" />;
}
const bitsEnabled = process.env.NEXT_PUBLIC_OMNI_BITS !== "off";
type Drag = {
  startX: number;
  startY: number;
  project: Project;
  original: Project;
  id?: string;
  size?: boolean;
};
type Menu =
  | "help"
  | "settings"
  | "artifacts"
  | "activity"
  | "tabs"
  | "objects"
  | "item"
  | "model"
  | "share"
  | null;
const formatTime = () =>
  new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
function Btn({
  name,
  onClick,
  children,
  pressed,
  disabled,
  className,
  wrapClassName,
  side = "bottom",
}: {
  name: string;
  onClick: () => void;
  children: React.ReactNode;
  pressed?: boolean;
  disabled?: boolean;
  className?: string;
  wrapClassName?: string;
  side?: "top" | "bottom" | "left" | "right";
}) {
  const button = (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={
        bitsEnabled
          ? className
          : [wrapClassName, className].filter(Boolean).join(" ") || undefined
      }
      title={bitsEnabled ? undefined : name}
      aria-label={name}
      onMouseDown={
        className === "theme-toggle"
          ? (e) => {
              if (document.activeElement?.matches("input,textarea"))
                e.preventDefault();
            }
          : undefined
      }
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </Button>
  );
  if (!bitsEnabled) return button;
  return (
    <WarmTooltip
      content={name}
      side={side}
      disabled={disabled}
      surfaceColor="var(--surface)"
      inkColor="var(--ink)"
      className={wrapClassName}
    >
      {button}
    </WarmTooltip>
  );
}
import { editDesign } from "../lib/composition";
import { viewCommand } from "../lib/result-layout";
import { armLookup, publicLookup } from "../lib/auto-lookup";
import { authHeaders, guest } from "../lib/guest";
const hosted = process.env.NEXT_PUBLIC_OMNI_HOSTED === "yes";
import { ProviderIcon, ProviderSettings } from "../components/ProviderSettings";
import { personalName, type Personal } from "../lib/personal";
import Access from "../components/Access";
export default function Page() {
  return hosted ? (
    <Access>
      <Workspace />
    </Access>
  ) : (
    <Workspace />
  );
}
function Workspace() {
  const hosted = process.env.NEXT_PUBLIC_OMNI_HOSTED === "yes" && !guest.active;
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    const clear = () => {
      root.style.removeProperty("--air-height");
      root.style.removeProperty("--air-offset");
    };
    const sync = () => {
      if (viewport.scale === 1 && viewport.height < innerHeight - 90) {
        root.style.setProperty("--air-height", viewport.height + "px");
        root.style.setProperty("--air-offset", viewport.offsetTop + "px");
      } else clear();
    };
    sync();
    viewport.addEventListener("resize", sync);
    viewport.addEventListener("scroll", sync);
    return () => {
      viewport.removeEventListener("resize", sync);
      viewport.removeEventListener("scroll", sync);
      clear();
    };
  }, []);
  const [project, setProject] = useState<Project>(),
    live = useRef<Project | undefined>(undefined),
    history = useRef<Project[]>([]),
    redo = useRef<Project[]>([]);
  const [mode, setMode] = useState("Work"),
    [menu, setMenu] = useState<Menu>(null),
    [pan, setPan] = useState(false),
    [save, setSave] = useState("Opening…"),
    [fault, setFault] = useState(""),
    [focus, setFocus] = useState(""),
    [run, setRun] = useState(""),
    [toast, notify] = useState(
      guest.active && !guest.auto
        ? "Local tools are ready. Cloud AI is unavailable."
        : "",
    );
  const [personal, setPersonal] = useState<Personal>();
  const [cloud, setCloud] = useState<string[]>([]),
    [models, setModels] = useState<string[]>([]),
    [modelInfo, setModelInfo] = useState(""),
    [preview, setPreview] = useState("");
  const [objectFilter, setObjectFilter] = useState(""),
    [confirmRemoveItem, setConfirmRemoveItem] = useState(false);
  const [canUndo, setCanUndo] = useState(false),
    [canRedo, setCanRedo] = useState(false);
  const [minimized, setMinimized] = useState(false);
  function openPrompt() {
    setMinimized(false);
    // Let the inert state clear and the opening transition start before focusing.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => bar.current?.focus({ preventScroll: true })),
    );
  }
  const plane = useRef<HTMLDivElement>(null);
  const fitItem = project && active(project).fitItem;
  function fittedHeight(i: Item) {
    return i.kind === "form" || i.kind === "generated"
      ? Math.max(620, i.h)
      : i.h;
  }
  const pendingCaret = useRef<{
    item: string;
    field: string;
    start: number | null;
    end: number | null;
  } | null>(null);
  useLayoutEffect(() => {
    const caret = pendingCaret.current;
    if (!caret || run) return;
    pendingCaret.current = null;
    const article = document.querySelector(
      `article[data-id="${CSS.escape(caret.item)}"]`,
    );
    if (!article || article.closest("[hidden]")) return;
    // The lazy OpenUI renderer can mount after the frame that removes the draft.
    const restore = () => {
      if (document.activeElement !== document.body) {
        observer.disconnect();
        return;
      }
      const target = article.querySelector<
        HTMLInputElement | HTMLTextAreaElement
      >(`:is(input, textarea)[data-statement="${CSS.escape(caret.field)}"]`);
      if (!target) return;
      observer.disconnect();
      target.focus({ preventScroll: true });
      if (
        caret.start !== null &&
        caret.end !== null &&
        target.selectionStart != null
      )
        target.setSelectionRange(caret.start, caret.end);
    };
    const observer = new MutationObserver(restore);
    observer.observe(article, { childList: true, subtree: true });
    restore();
    return () => observer.disconnect();
  }, [project, run]);
  const drag = useRef<Drag | null>(null),
    bar = useRef<HTMLTextAreaElement>(null),
    space = useRef(false),
    file = useRef<HTMLInputElement>(null),
    pending = useRef<AbortController | null>(null),
    drawerRef = useRef<HTMLElement>(null),
    drawerTriggerRef = useRef<HTMLElement | null>(null),
    restoreFocusRef = useRef(false),
    prevMenuRef = useRef<Menu>(null);
  function showMenu(next: Menu, restoreOnClose = false) {
    if (next && !menu) {
      drawerTriggerRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
    }
    if (!next) {
      restoreFocusRef.current = restoreOnClose;
      setObjectFilter("");
      setConfirmRemoveItem(false);
    } else if (next !== menu) {
      setObjectFilter("");
      setConfirmRemoveItem(false);
    }
    setMenu(next);
  }
  useLayoutEffect(() => {
    const panel = drawerRef.current;
    const trigger = drawerTriggerRef.current;
    const workspace = panel?.parentElement;
    if (!panel || !workspace || !trigger || !menu) return;
    if (
      menu !== "model" &&
      !(
        (menu === "tabs" && trigger.closest(".project, [role=tab]")) ||
        (menu === "objects" && trigger.closest(".rail")) ||
        (menu === "item" && trigger.closest(".handle-actions"))
      )
    )
      return;

    // Position in workspace coordinates, including the mobile keyboard offset.
    const place = () => {
      const bounds = workspace.getBoundingClientRect();
      const anchor = trigger.getBoundingClientRect();
      const gap = 8,
        edge = 10;
      const above = anchor.top - bounds.top - gap;
      const below = bounds.bottom - anchor.bottom - gap;
      const up = above > below;
      const room = Math.max(above, below) - edge;
      const compact = room < 155 && menu !== "model";
      const left = clamp(
        anchor.left - bounds.left - 8,
        edge,
        bounds.width - panel.offsetWidth - edge,
      );
      panel.dataset.anchor = compact ? "sheet" : up ? "above" : "below";
      panel.style.left = left + "px";
      panel.style.right = "auto";
      panel.style.maxHeight =
        Math.max(0, compact ? bounds.height - edge * 2 : room) + "px";
      panel.style.top = compact
        ? "auto"
        : up
          ? "auto"
          : bounds.height - below + "px";
      panel.style.bottom = compact
        ? edge + "px"
        : up
          ? bounds.height - above + "px"
          : "auto";
      panel.style.setProperty(
        "--pivot",
        clamp(
          anchor.left - bounds.left + anchor.width / 2 - left,
          0,
          panel.offsetWidth,
        ) + "px",
      );
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(workspace);
    observer.observe(trigger);
    const dock = trigger.closest(".dock");
    if (dock) observer.observe(dock);
    window.visualViewport?.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      window.visualViewport?.removeEventListener("resize", place);
      panel.removeAttribute("data-anchor");
      panel.removeAttribute("style");
    };
  }, [menu]);
  useEffect(() => {
    if (menu) {
      const raf = requestAnimationFrame(() => {
        const panel = drawerRef.current;
        if (!panel) return;
        const preferred =
          panel.querySelector<HTMLElement>(
            ".model-option[aria-pressed=true]",
          ) ??
          panel.querySelector<HTMLElement>(".model-option") ??
          panel.querySelector<HTMLElement>(".confirm-row .ghost") ??
          panel.querySelector<HTMLElement>(".drawer-search") ??
          panel.querySelector<HTMLElement>(
            "[data-drawer-close], button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled)",
          );
        preferred?.focus({ preventScroll: true });
      });
      prevMenuRef.current = menu;
      return () => cancelAnimationFrame(raf);
    }
    if (!menu && prevMenuRef.current) {
      if (
        restoreFocusRef.current &&
        drawerTriggerRef.current?.isConnected &&
        (document.activeElement === document.body || !document.activeElement)
      ) {
        drawerTriggerRef.current.focus({ preventScroll: true });
      }
      restoreFocusRef.current = false;
      drawerTriggerRef.current = null;
    }
    prevMenuRef.current = menu;
  }, [menu]);
  useEffect(() => {
    let open = true;
    loadProject()
      .then(hydrateLegacyForms)
      .then((p) => {
        if (open && guest.active && p.rev === 0) {
          p = { ...p, model: guest.auto ? "Auto cloud" : "Local" };
        }
        if (open) {
          if (p.model.startsWith("My ")) p = { ...p, model: "Local" };
          if (
            guest.active &&
            (!guest.auto ||
              !["Local", "Auto cloud", "Gemini", "Groq"].includes(p.model))
          )
            p = { ...p, model: "Local" };
          live.current = p;
          setProject(p);
          setSave(hosted ? "Saved to cloud" : "Saved locally");
        }
      })
      .catch(() =>
        setFault(
          "Storage unavailable. Enable site data to open this workspace.",
        ),
      );
    return () => {
      open = false;
    };
  }, [hosted]);
  function commit(
    p: Project,
    remember = true,
    event?: string,
    previous?: Project,
  ) {
    const old = live.current!;
    if (remember) {
      history.current = [...history.current.slice(-39), previous || old];
      redo.current = [];
    }
    const next = {
      ...p,
      rev: old.rev + 1,
      activity: event
        ? [formatTime() + " · " + event, ...p.activity].slice(0, 100)
        : p.activity,
    };
    setCanUndo(!!history.current.length);
    setCanRedo(!!redo.current.length);
    live.current = next;
    setProject(next);
    setSave("Saving…");
    saveProject(next, old.rev)
      .then(() => {
        if (live.current === next)
          setSave(hosted ? "Saved to cloud" : "Saved locally");
      })
      .catch((err) => {
        setFault(err.message || "Unable to save. Download a backup.");
        setSave("Unsaved");
      });
  }
  function changeTab(
    fn: (t: Tab) => Tab,
    remember = true,
    event?: string,
    id?: string,
  ) {
    const p = live.current!;
    commit(
      {
        ...p,
        tabs: p.tabs.map((t) => (t.id === (id || p.active) ? fn(t) : t)),
      },
      remember,
      event,
    );
  }
  function edit(d: Partial<Tab>, remember = true) {
    changeTab(
      (t) => ({
        ...t,
        ...("answer" in d && {
          clarification: undefined,
          retryText: undefined,
        }),
        ...d,
      }),
      remember,
    );
  }
  function patchItem(
    id: string,
    update: Partial<Item>,
    remember = true,
    tabId?: string,
  ) {
    changeTab(
      (t) => ({
        ...t,
        items: t.items.map((i) =>
          i.id === id ? { ...i, ...update, rev: i.rev + 1 } : i,
        ),
      }),
      remember,
      undefined,
      tabId,
    );
  }
  function answer(text: string) {
    edit({ answer: text, draft: "" }, false);
  }
  const lastViewport = useRef<{ w: number; h: number } | null>(null);
  function viewport() {
    const el = plane.current;
    // Suspense can detach refs while the first streamed renderer loads.
    if (!el?.clientWidth || !el.clientHeight)
      return (
        lastViewport.current ?? {
          w: Math.max(100, window.innerWidth),
          h: Math.max(100, window.innerHeight - 220),
        }
      );
    // On first insertion the centered prompt moves to the footer.
    const empty = el.closest(".empty");
    const reserve = empty
      ? (empty.querySelector(".composer")?.clientHeight ?? 112) +
        (matchMedia("(min-width:1100px) and (min-height:640px)").matches
          ? 40
          : (empty.querySelector(".canvas-actions")?.clientHeight ?? 0)) +
        54
      : 0;
    const size = {
      w: el.clientWidth,
      h: Math.max(100, el.clientHeight - reserve),
    };
    lastViewport.current = size;
    return size;
  }
  function add(
    kind: Kind,
    data: Data = {},
    link?: string,
    title?: string,
    tabId?: string,
  ) {
    const p = live.current!,
      t = p.tabs.find((o) => o.id === (tabId || p.active));
    if (!t) return;
    if (kind === "form" && !data.code) return;
    if (["inventory", "table"].includes(kind) && !data.board)
      data = {
        ...data,
        board: makeBoard(
          [],
          "Manual entry",
          kind === "inventory" ? "inventory" : "table",
        ),
      };
    if (data.board && /kanban/i.test(String(data.query || "")))
      data = { ...data, board: { ...data.board, mode: "kanban" } };
    const item = makeItem(t, kind, data, link, title);
    const { w, h } = viewport();
    if (data.resultLayout) item.w = Math.max(280, Math.min(item.w, w - 24));
    if (t.items.length || w <= 720 || innerHeight <= 500)
      item.h = Math.min(item.h, Math.max(240, h - 24));
    const z = clamp(Math.min(1, (w - 20) / item.w, (h - 20) / item.h), 0.15, 1);
    const autoFit = !t.items.length;
    changeTab(
      (a) => ({
        ...a,
        items: [...a.items, item],
        fitItem: autoFit ? item.id : undefined,
        selected: [item.id],
        answer: undefined,
        clarification: undefined,
        retryText: undefined,
        context: undefined,
        z,
        x: Math.round(w / 2 - (item.x + item.w / 2) * z),
        y: Math.round(h / 2 - (item.y + item.h / 2) * z),
      }),
      true,
      "Added " + item.title,
      t.id,
    );
    setFocus("");
    showMenu(null);
    setMode("Work");
    return item.id;
  }
  function zoom(value?: number) {
    const t = active(live.current!),
      { w, h } = viewport();
    if (value) {
      const z = clamp(value, 0.15, 2.5);
      edit(
        {
          z,
          fitItem: undefined,
          x: w / 2 - ((w / 2 - t.x) * z) / t.z,
          y: h / 2 - ((h / 2 - t.y) * z) / t.z,
        },
        false,
      );
      return;
    }
    const items = t.items;
    if (items.length === 1 && w > 720 && h >= 180 && innerHeight > 500) {
      const i = items[0];
      const ow = Math.min(i.w, w - 24),
        oh = Math.min(fittedHeight(i), h - 24);
      edit(
        {
          z: 1,
          fitItem: i.id,
          x: Math.round((w - ow) / 2 - i.x),
          y: Math.round((h - oh) / 2 - i.y),
        },
        false,
      );
      return;
    }
    if (!items.length) {
      edit({ x: 0, y: 0, z: 1 }, false);
      return;
    }
    const l = Math.min(...items.map((i) => i.x)),
      top = Math.min(...items.map((i) => i.y)),
      r = Math.max(...items.map((i) => i.x + i.w)),
      b = Math.max(...items.map((i) => i.y + i.h));
    const z = clamp(
      Math.min(1, (w - 20) / (r - l), (h - 20) / (b - top)),
      0.15,
      1,
    );
    edit(
      {
        z,
        fitItem: items.length === 1 ? items[0].id : undefined,
        x: (w - (r + l) * z) / 2,
        y: (h - (b + top) * z) / 2,
      },
      false,
    );
  }
  function undo(forward = false) {
    const src = forward ? redo : history,
      dst = forward ? history : redo,
      p = src.current.pop(),
      cur = live.current!;
    if (!p) return;
    dst.current.push(cur);
    commit(
      { ...restoreViews(cur, p), theme: p.theme, name: p.name },
      false,
      forward ? "Redid workspace edit" : "Undid workspace edit",
    );
    setFocus("");
    showMenu(null);
  }
  function switchTab(id: string) {
    commit({ ...live.current!, active: id }, false);
    setMode("Work");
    showMenu(null);
    setFocus("");
  }
  function closeTab(id: string) {
    const p = live.current!;
    const index = p.tabs.findIndex((tab) => tab.id === id);
    if (index < 0 || p.tabs.length === 1 || (running && runTab === id)) return;
    const tabs = p.tabs.filter((tab) => tab.id !== id);
    const next =
      p.active === id ? tabs[Math.min(index, tabs.length - 1)].id : p.active;
    commit({ ...p, tabs, active: next, closed: p.tabs[index] });
    if (id === p.active) {
      setMode("Work");
      setFocus("");
    }
    showMenu(null);
    requestAnimationFrame(() =>
      document.getElementById("tab-" + next)?.focus(),
    );
  }
  function newTab(copy = false) {
    const p = live.current!,
      old = active(p),
      n = copy ? duplicateTab(old) : tab(p.tabs.length + 1);
    if (!copy) {
      let number = p.tabs.length + 1;
      while (p.tabs.some((item) => item.title === n.title))
        n.title = "Canvas " + ++number;
    }

    commit({ ...p, active: n.id, tabs: [...p.tabs, n] });
    showMenu(null);
    setFocus("");
    setMode("Work");
  }
  function closeItem() {
    const t = active(live.current!),
      s = selected(t);
    if (!s) return;
    edit({
      items: t.items.filter((i) => i.id !== s.id && i.source !== s.id),
      selected: [],
    });
    setFocus("");
    showMenu(null);
  }
  function copyItem(s: Item) {
    if (s.kind === "chart" && s.source) {
      const src = active(live.current!).items.find((i) => i.id === s.source);
      if (src)
        add("table", privateCopy(src.data), undefined, "Chart data copy");
      return;
    }
    add(
      s.kind,
      privateCopy(s.data),
      ["responses", "remote"].includes(s.kind) ? s.source : undefined,
      s.title +
        (["responses", "remote"].includes(s.kind) ? " linked copy" : " copy"),
    );
  }
  const modelRequest = useRef<AbortController | null>(null);
  const [modelError, setModelError] = useState(false);
  useEffect(() => {
    if (menu !== "model") return;
    return () => modelRequest.current?.abort();
  }, [menu]);

  async function discover(trigger?: HTMLButtonElement) {
    if (trigger) {
      showMenu("model");
      drawerTriggerRef.current = trigger;
    }
    modelRequest.current?.abort();
    const controller = new AbortController();
    modelRequest.current = controller;
    const timer = setTimeout(() => controller.abort("timeout"), 10000);
    setModelError(false);
    setModelInfo("Checking models…");
    setModels([]);
    try {
      const response = await fetch("/api/generate", {
        headers: await authHeaders(),
        signal: controller.signal,
        cache: "no-store",
      });
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (!Array.isArray(result.models)) throw new Error();
      if (controller.signal.aborted) return;
      const names = new Set<string>(
        result.models.filter(
          (name: unknown) =>
            typeof name === "string" && name.trim() && name !== "Local",
        ),
      );
      setCloud(Array.isArray(result.cloud) ? result.cloud : []);
      setModels([...names]);
      setModelInfo(
        result.error ||
          (names.size
            ? "Your prompt and selected layout go to the local model server."
            : "No other models are available."),
      );
      setModelError(!names.size);
    } catch {
      if (controller.signal.aborted && controller.signal.reason !== "timeout")
        return;
      setModelError(true);
      setModelInfo("Couldn’t load models. Local tools are still available.");
    } finally {
      clearTimeout(timer);
    }
  }
  function switchModel(model: string) {
    if (live.current?.model === model && !pending.current) {
      showMenu(null, true);
      return;
    }
    if (pending.current && !pending.current.signal.aborted) {
      setPhase("interrupted");
      pending.current.abort();
      const request = originalRequest.current;
      changeTab(
        (tab) => ({
          ...tab,
          draft: tab.draft || request,
          answer:
            "Generation stopped. Review your request before sending it to another model.",
        }),
        false,
        undefined,
        runTab,
      );
    }
    setRun("");
    setPreview("");
    showMenu(null, true);
    commit(
      { ...live.current!, model },
      false,
      "Switched to " + model + " · no external calls replayed",
    );
  }
  const draftValues = useRef<Record<string, string>>({});
  const [previewInputs, setPreviewInputs] = useState<Record<string, string>>(
    {},
  );
  function updatePreviewInputs(next: Record<string, string>) {
    draftValues.current = next;
    setPreviewInputs(next);
  }
  const retry = useRef(new Map<string, PendingAnswers>());
  const [phase, setPhase] = useState<Phase>("idle");
  const originalRequest = useRef("");
  useEffect(() => {
    const root = document.documentElement;
    const pause = () => root.classList.toggle("air-paused", document.hidden);
    pause();
    document.addEventListener("visibilitychange", pause);
    return () => {
      document.removeEventListener("visibilitychange", pause);
      root.classList.remove("air-paused");
    };
  }, []);
  useEffect(() => {
    if (!["complete", "failed", "interrupted"].includes(phase)) return;
    const timer = setTimeout(
      () => setPhase("idle"),
      phase === "complete" ? 700 : 2400,
    );
    return () => clearTimeout(timer);
  }, [phase]);
  const [runTab, setRunTab] = useState("");
  const [draftTarget, setDraftTarget] = useState<string>();
  const [review, setReview] = useState<{
    tab: string;
    id: string;
    revision: number;
    request: string;
    patch: Partial<Item>;
    labels: string[];
  }>();
  function resolveReview(apply: boolean) {
    if (!review) return;
    const t = active(live.current!);
    if (t.id !== review.tab) return;
    const target = t.items.find((i) => i.id === review.id);
    setReview(undefined);
    if (!apply) return;
    if (!target || target.rev !== review.revision) {
      edit(
        {
          answer:
            "This item changed during review. Check the current version and try again.",
          draft: t.draft || review.request,
        },
        false,
      );
      return;
    }
    patchItem(target.id, review.patch, true, t.id);
  }
  const [draftMode, setDraftMode] = useState("");
  const [partialText, setPartialText] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [progress, setProgress] = useState({ ready: 0, total: 0 });
  const [generation, setGeneration] = useState(0);
  const running = !!run;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(
      () => setElapsed(Math.floor((performance.now() - generation) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, [running, generation]);
  async function generate(text: string, p: Project, t: Tab, item?: Item) {
    viewport();
    setReview(undefined);
    if (
      pending.current &&
      !pending.current.signal.aborted &&
      runTab &&
      runTab !== t.id
    ) {
      const prior = originalRequest.current;
      changeTab(
        (tab) => ({
          ...tab,
          draft: tab.draft || prior,
          retryText: prior,
          answer:
            "Stopped when another canvas started generating. Your draft is here.",
        }),
        false,
        undefined,
        runTab,
      );
    }
    pending.current?.abort();
    const ctrl = new AbortController();
    pending.current = ctrl;
    originalRequest.current = text;
    setPhase("processing");
    let saved = retry.current.get(t.id) ?? readPending(p.id, t.id);
    const draft: PendingAnswers = {
      tab: t.id,
      request: text,
      schema: "",
      values: {},
    };
    updatePreviewInputs({});
    setRunTab(t.id);
    function keepAnswers() {
      if (
        !item &&
        pending.current === ctrl &&
        Object.keys(draftValues.current).length
      ) {
        const checkpoint = { ...draft, values: draftValues.current };
        retry.current.set(t.id, checkpoint);
        storePending(p.id, t.id, checkpoint);
      }
    }
    ctrl.signal.addEventListener("abort", keepAnswers, { once: true });
    window.addEventListener("pagehide", keepAnswers);
    setDraftTarget(item?.id);
    setDraftMode(item ? "" : crypto.randomUUID());
    let raf = 0,
      latest = "";
    const board = item?.data.board as BoardData | undefined;
    const base = item && !board ? String(item.data.code || "") : "";
    const clarifying = !item && needsGoal(text);
    const start = performance.now();
    setGeneration(start);
    setElapsed(0);
    setPartialText("");
    setProgress({ ready: 0, total: 0 });
    setRun("Waiting for " + p.model);
    setPreview("");
    edit({ draft: "", answer: undefined }, false);
    let received = false;
    try {
      const { collect } = await import("../lib/stream");
      const useKey = p.model.startsWith("My ");
      if (useKey && (!personal || personalName(personal) !== p.model))
        throw Error("Add your key again in Settings or select another model.");
      const options = {
        method: "POST",
        redirect: "error" as const,
        headers: {
          "Content-Type": "application/json",
          ...(await authHeaders()),
        },
        body: JSON.stringify({
          text,
          base,
          model: p.model,
          personal: useKey ? personal : undefined,
          columns: board?.columns,
        }),
        signal: ctrl.signal,
      };
      const request = () => fetch("/api/generate", options);
      let res = await request();
      // The guest gateway rejects rapid follow-ups before reserving a model
      // call. Wait through one short cooldown only. Never replay a stream.
      const delay = Number(res.headers.get("Retry-After"));
      if (guest.active && res.status === 429 && delay > 0 && delay <= 10) {
        ctrl.signal.throwIfAborted();
        setRun("Free plan cooldown · retry in " + delay + "s");
        await new Promise<void>((resolve, reject) => {
          const cancel = () => {
            clearTimeout(timer);
            reject(ctrl.signal.reason);
          };
          const timer = setTimeout(() => {
            ctrl.signal.removeEventListener("abort", cancel);
            resolve();
          }, delay * 1000);
          ctrl.signal.addEventListener("abort", cancel, { once: true });
        });
        ctrl.signal.throwIfAborted();
        setRun("Waiting for " + p.model);
        res = await request();
      }
      if (guest.active && res.status === 429) {
        const seconds = Number(res.headers.get("Retry-After")) || 60;
        throw Error(
          "Free plan limit reached. Try again in " +
            (seconds < 60
              ? seconds + " seconds"
              : Math.ceil(seconds / 60) + " minutes") +
            ".",
        );
      }
      if (guest.active && res.status === 413)
        throw Error(
          "Free plan limit is 1,200 prompt characters and 8,000 layout characters.",
        );
      let serving = p.model,
        completedLines = "";
      const result = await collect(
        res,
        ctrl.signal,
        (partial) => {
          if (ctrl.signal.aborted || pending.current !== ctrl) return;
          latest = partial;
          if (!raf)
            raf = requestAnimationFrame(() => {
              raf = 0;
              if (!ctrl.signal.aborted && pending.current === ctrl) {
                setPhase("streaming");
                if (clarifying) {
                  setRun("Preparing a question");
                  return;
                }
                setPartialText(streamingText(latest));
                const end = latest.trimEnd().endsWith(")")
                  ? latest.length
                  : latest.lastIndexOf("\n") + 1;
                const complete = latest.slice(0, end).trim();
                if (complete === completedLines) return;
                completedLines = complete;
                const { schema, ready, total } = previewProgram(complete, base);
                setProgress({ ready, total });
                setRun(serving);
                if (schema !== draft.schema) {
                  draft.schema = schema;
                  updatePreviewInputs({
                    ...(item && base && schema
                      ? compatibleValues(
                          base,
                          schema,
                          (item.data.values || {}) as Record<string, string>,
                        )
                      : resumeAnswers(saved, t.id, text, schema)),
                    ...draftValues.current,
                  });
                  setPreview(schema);
                }
              }
            });
        },
        (name, repair) => {
          if (ctrl.signal.aborted || pending.current !== ctrl) return;
          if (raf) cancelAnimationFrame(raf);
          if (draft.schema && Object.keys(draftValues.current).length) {
            saved = { ...draft, values: draftValues.current };
            keepAnswers();
          }
          draft.schema = "";
          updatePreviewInputs({});
          raf = 0;
          completedLines = "";
          serving = name;
          setPreview("");
          setPartialText("");
          setProgress({ ready: 0, total: 0 });
          setRun((repair ? "Repairing layout · " : "Connecting · ") + name);
        },
      );

      received = true;
      // Leave an active IME in place until the user accepts or leaves its composition.
      const composing = document.activeElement;
      if (
        composing?.matches(".draft-fields [data-composing]") &&
        !ctrl.signal.aborted
      )
        await new Promise<void>((resolve) => {
          const finish = () => {
            composing.removeEventListener("compositionend", finish);
            composing.removeEventListener("blur", finish);
            ctrl.signal.removeEventListener("abort", finish);
            queueMicrotask(resolve);
          };
          composing.addEventListener("compositionend", finish);
          composing.addEventListener("blur", finish);
          ctrl.signal.addEventListener("abort", finish);
        });
      const current = live.current!,
        tab = current.tabs.find((a) => a.id === t.id);
      if (
        ctrl.signal.aborted ||
        pending.current !== ctrl ||
        !tab ||
        p.model !== current.model
      )
        return;
      const latestRevision = item
        ? (tab.items.find((i) => i.id === item.id)?.rev ?? -1)
        : 0;
      const outcome = board
        ? validateGridEdit(
            result.code,
            board.columns,
            item?.rev,
            latestRevision,
          )
        : validateGeneration(
            text,
            base,
            result.code,
            item?.rev,
            latestRevision,
          );
      if (outcome.type === "ask") {
        changeTab(
          (a) => ({
            ...a,
            answer: outcome.question,
            clarification: {
              request: text,
              question: outcome.question,
              options: outcome.options,
              target: item?.id,
              revision: item?.rev,
            },
          }),
          false,
          undefined,
          t.id,
        );
      } else if (outcome.type === "grid") {
        if (item && board) {
          const columns = outcome.columns;
          const rows = board.rows.map((row) => ({
            ...row,
            values: Object.fromEntries(
              columns.map((k) => [k, row.values[k] ?? ""]),
            ),
          }));
          patchItem(
            item.id,
            { data: { ...item.data, board: { ...board, columns, rows } } },
            true,
            t.id,
          );
        } else
          add(
            "table",
            { board: makeBoard([], "Manual entry", "table", outcome.columns) },
            undefined,
            outcome.title,
            t.id,
          );
      } else if (outcome.type === "tool") {
        const { kind, query } = outcome;
        add(
          kind,
          kind === "note" || kind === "checklist" ? { body: query } : { query },
          undefined,
          undefined,
          t.id,
        );
      } else {
        const { code, blocks } = outcome,
          first = blocks[0];
        const formula = blocks.find((block) => block.type === "Formula");
        const autoTitle = (
          first.type === "TextBlock"
            ? first.props.text
            : formula
              ? formula.props.label + " calculator"
              : first.props.label
        )
          .trim()
          .slice(0, 60);
        if (item && route(text, false) !== "explain") {
          const { kept, affected } = planEdit(
            base,
            code,
            (item.data.values || {}) as Record<string, string>,
          );
          const patch = {
            ...(item.title === item.data.autoTitle && { title: autoTitle }),
            data: {
              ...item.data,
              ...(item.title === item.data.autoTitle && { autoTitle }),
              code,
              values: kept,
              step: 0,
            },
          };
          if (affected.length)
            setReview({
              tab: t.id,
              id: item.id,
              revision: item.rev,
              request: text,
              patch,
              labels: affected,
            });
          else patchItem(item.id, patch, true, t.id);
        } else if (
          blocks.length === 1 &&
          first.type === "TextBlock" &&
          !first.props.effect
        )
          changeTab(
            (a) => ({
              ...a,
              answer: first.props.text,
              calc: undefined,
              context: {
                request: text.slice(-600),
                reply: first.props.text.slice(0, 1000),
              },
            }),
            false,
            undefined,
            t.id,
          );
        else {
          const field = document.activeElement;
          const caret =
            field instanceof HTMLInputElement ||
            field instanceof HTMLTextAreaElement
              ? {
                  id: field.dataset.statement,
                  start: field.selectionStart,
                  end: field.selectionEnd,
                  provisional: field.closest(".draft-fields"),
                }
              : undefined;
          const values = {
            ...resumeAnswers(saved, t.id, text, code),
            ...resumeAnswers(
              { ...draft, values: draftValues.current },
              t.id,
              text,
              code,
            ),
          };
          add(
            "generated",
            { code, autoTitle, values: cleanAnswers(code, values) },
            undefined,
            autoTitle,
            t.id,
          );
          retry.current.delete(t.id);
          storePending(p.id, t.id);
          const added = live.current!.tabs.find((v) => v.id === t.id)
            ?.selected[0];
          if (
            caret?.id &&
            caret.provisional &&
            added &&
            Object.hasOwn(values, caret.id)
          )
            pendingCaret.current = {
              item: added,
              field: caret.id,
              start: caret.start,
              end: caret.end,
            };
        }
      }
      commit(
        live.current!,
        false,
        p.model +
          " · " +
          Math.round(performance.now() - start) +
          " ms · " +
          (result.usage || "unreported") +
          " tokens · " +
          (result.provider || "local"),
      );
      setPhase("complete");
    } catch (e) {
      if (!ctrl.signal.aborted && pending.current === ctrl) setPhase("failed");
      keepAnswers();
      if (!ctrl.signal.aborted && pending.current === ctrl)
        changeTab(
          (a) => ({
            ...a,
            draft: a.draft || text,
            retryText: text,
            answer:
              e instanceof TypeError
                ? received
                  ? "The response arrived but the canvas couldn’t apply it. Your work is unchanged. Try a simpler layout."
                  : "The stream was interrupted. Your work is unchanged. Retry when connected."
                : e instanceof SyntaxError ||
                    (e instanceof Error && e.name === "ZodError")
                  ? "The model returned an unsupported layout. Retry or choose another model."
                  : e instanceof Error
                    ? e.message.slice(0, 180)
                    : "Unable to build tool.",
          }),
          false,
          undefined,
          t.id,
        );
    } finally {
      ctrl.signal.removeEventListener("abort", keepAnswers);
      window.removeEventListener("pagehide", keepAnswers);
      cancelAnimationFrame(raf);
      if (pending.current === ctrl) {
        setRun("");
        setPreview("");
        setPartialText("");
        pending.current = null;
      }
    }
  }
  function command(raw: string) {
    const text = raw.trim();
    if (!text) return;
    const p = live.current!,
      t = active(p),
      s = selected(t),
      n = calculate(text);
    if (
      !t.clarification &&
      text.includes(sourceMarker) &&
      p.model !== "Local" &&
      !["restricted", "cancel"].includes(route(text, false))
    ) {
      void generate(text, p, t);
      return;
    }
    if (
      !t.clarification &&
      s?.kind === "table" &&
      s.data.board &&
      t.selected.length === 1
    ) {
      const composition = editDesign(
        text,
        s.data.board as BoardData,
        s.data.composition,
        (s.data.resultLayout ||
          "Reader") as import("../lib/result-layout").Layout,
      );
      if (composition) {
        patchItem(s.id, {
          data: {
            ...s.data,
            composition,
            board: { ...(s.data.board as BoardData), resultSettings: {} },
            custom: true,
            resultLayout:
              s.data.resultLayout === "Table"
                ? "Reader"
                : s.data.resultLayout || "Reader",
          },
        });
        edit({ draft: "", answer: undefined }, false);
        return;
      }
    }
    const resultLayout = viewCommand(text);
    if (
      !t.clarification &&
      resultLayout &&
      s?.kind === "table" &&
      s.data.board &&
      t.selected.length === 1
    ) {
      patchItem(s.id, { data: { ...s.data, resultLayout, custom: false } });
      edit({ draft: "", answer: undefined }, false);
      return;
    }
    const question = lookupQuestion(t.clarification?.request ?? text);
    const answering =
      t.clarification &&
      question &&
      t.clarification.question === question.question;
    const cancelled = route(text, false) === "cancel";
    if (
      !t.clarification &&
      s?.kind === "generated" &&
      t.selected.length === 1 &&
      s.data.code &&
      !s.data.original &&
      /^(?:also |now )?(?:add|include|show|find) /i.test(text)
    ) {
      const blocks = readProgram(String(s.data.code));
      const searches = blocks.filter((b) => b.type === "Lookup");
      const next = relatedLookup(
        text,
        searches.map((b) => b.props),
      );
      if (next && blocks.length === searches.length && searches.length < 4) {
        let index = blocks.length + 1;
        while (blocks.some((b) => b.id === "search" + index)) index++;
        const code = encode([
          ...blocks,
          { id: "search" + index, type: "Lookup", props: next },
        ]);
        const title =
          searches[0].props.query + " · " + (blocks.length + 1) + " sources";
        patchItem(s.id, {
          ...(s.title === s.data.autoTitle && { title }),
          data: { ...s.data, code, autoTitle: title },
        });
        edit({ draft: "", answer: undefined }, false);
        return;
      }
    }
    if (question && !t.clarification) {
      edit(
        {
          answer: question.question,
          draft: "",
          clarification: {
            request: text,
            question: question.question,
            options: question.options,
          },
        },
        false,
      );
      return;
    }
    const spokenLink = text.match(
      /^(?:please )?transcribe(?: (?:this|the))?(?: (?:video|recording))? (https:\/\/\S+)$/i,
    )?.[1];
    const spokenVideo = spokenLink && youtubeId(spokenLink);
    if (
      !t.clarification &&
      (spokenVideo ||
        /^(?:\/transcribe|(?:please )?(?:transcribe|(?:auto(?:matically)? )?(?:generate|create|add) (?:a )?(?:transcript|captions|subtitles)(?: for)?)(?: (?:my|this|a|the|an))?(?: (?:audio|recording|video|lecture|clip|file|podcast)){0,2})[.!?]*$/i.test(
          text,
        ))
    ) {
      edit({ draft: "" }, false);
      const label = spokenVideo
        ? "Video and transcript"
        : "Transcribe a recording";
      add(
        "generated",
        {
          code: encode([
            ...(spokenVideo
              ? [
                  {
                    id: "video",
                    type: "Lookup" as const,
                    props: {
                      label: "Source video",
                      source: "youtube" as const,
                      query: "https://youtu.be/" + spokenVideo,
                    },
                  },
                ]
              : []),
            {
              id: "speech",
              type: "Transcript",
              props: {
                label: spokenVideo
                  ? "YouTube does not share playback audio. Choose an authorized copy."
                  : label,
              },
            },
          ]),
          autoTitle: label,
          values: {},
        },
        undefined,
        label,
        t.id,
      );
      return;
    }
    if (
      !t.clarification &&
      /^(?:\/browse|(?:open )?(?:web browser|page reader))$/i.test(text)
    ) {
      edit({ draft: "" }, false);
      add("pages", { reader: true }, undefined, "Page reader", t.id);
      return;
    }
    const address = text.match(
      /^(?:(?:please )?(?:read|\/?browse|open|inspect|play|watch|show(?: me)?|fetch)(?: (?:this|the))?(?: (?:page|url|link|video|website))?\s+)?(https:\/\/[^\s]+)$/i,
    )?.[1];
    if (address && !t.clarification) {
      const video = youtubeId(address);
      if (!video) {
        edit({ draft: "" }, false);
        add(
          "pages",
          {
            urls: address,
            reader: /^(?:https:|(?:please )?\/?browse )/i.test(text),
          },
          undefined,
          "Page reader",
          t.id,
        );
        return;
      }
    }
    if (
      !t.clarification &&
      process.env.NEXT_PUBLIC_OMNI_HOSTED === "yes" &&
      p.model === "Auto cloud" &&
      publicLookup(text) &&
      route(text, false) !== "restricted"
    ) {
      edit({ draft: "" }, false);
      const id = add("monid", { query: text }, undefined, "Live search", t.id);
      if (id) armLookup(id, text);
      return;
    }
    const lookups =
      answering && !cancelled
        ? lookupCommands("/" + question.source + " " + text)
        : !t.clarification &&
          lookupCommands(
            address ? "/youtube https://youtu.be/" + youtubeId(address) : text,
          );
    if (lookups) {
      const label =
        lookups.length === 1
          ? lookups[0].label
          : lookups.length +
            " sources · " +
            [...new Set(lookups.map((x) => x.query))].join(" / ").slice(0, 75);
      edit({ draft: "" }, false);
      add(
        "generated",
        {
          code: encode(
            lookups.map((props, i) => ({
              id: i ? "search" + (i + 1) : "lookup",
              type: "Lookup",
              props,
            })),
          ),
          autoTitle: label,
          values: {},
        },
        undefined,
        label,
        t.id,
      );
      return;
    }
    if (answering && !cancelled) {
      edit(
        {
          answer: "Enter between 2 and 120 characters.",
          clarification: t.clarification,
        },
        false,
      );
      return;
    }
    if (text.startsWith("/") && !t.clarification) {
      if (p.model !== "Local") void generate(text, p, t);
      else
        edit(
          {
            draft: text,
            retryText: text,
            answer: "Describe what you need and choose an AI model.",
          },
          false,
        );
      return;
    }
    if (t.clarification && route(text, false) !== "cancel") {
      const q = t.clarification;
      const target = t.items.find((i) => i.id === q.target);
      if (q.target && (!target || target.rev !== q.revision)) {
        edit(
          {
            answer:
              "The selected tool changed. Please retry from the current version.",
            draft: q.request,
          },
          false,
        );
        return;
      }
      const request =
        q.request +
        "\nClarification requested: " +
        q.question +
        "\nUser chose: " +
        text;
      if (
        p.model === "Local" ||
        request.length > (guest.active ? 1200 : 4000)
      ) {
        edit(
          {
            answer:
              p.model === "Local"
                ? "Choose an AI model to continue."
                : "Shorten the request and try again.",
            draft: request.slice(0, 4000),
          },
          false,
        );
        return;
      }
      void generate(request, p, t, target);
      return;
    }
    if (n) {
      edit({ answer: String(n.value), calc: n, draft: "" }, false);
      return;
    }
    const operation = commandText(text);
    if (
      /^(?:(?:show(?: me)?|view|open|list) )?(?:my |the )?(?:saved (?:exports|files)|export history)$/i.test(
        operation,
      )
    ) {
      edit({ draft: "" }, false);
      showMenu("artifacts");
      return;
    }
    const action = route(
      text,
      !!t.calc && (!s || t.answer === String(t.calc.value)),
    );
    if (action === "cancel") {
      if (t.clarification) {
        edit({ answer: undefined, draft: t.clarification.request }, false);
        return;
      }
      if (running && runTab !== t.id) {
        answer("Stop generation from its original tab.");
        return;
      }
      pending.current?.abort();
      const stopped = !!pending.current && runTab === t.id;
      if (stopped) setPhase("interrupted");
      setRun("");
      setPreview("");
      if (stopped)
        edit(
          {
            answer: "Stopped generation. No draft was applied.",
            draft:
              t.draft && t.draft !== "cancel"
                ? t.draft
                : originalRequest.current,
          },
          false,
        );
      else
        answer(
          "No generation is running. Use Stop on the service to stop waiting. Submitted actions stay recorded.",
        );
      return;
    }
    if (/\b(captcha|bypass)\b/i.test(text)) {
      answer(
        "Complete verification yourself on the original site, or choose an authorized export. No automation has run.",
      );
      return;
    }
    if (
      /\b(subscription|account|private)\b.*\b(without|no) (credentials|permission|login)\b/i.test(
        text,
      )
    ) {
      answer(
        "Use an authorized export or connect the account first. No account was read.",
      );
      return;
    }
    if (action === "restricted") {
      answer(
        "That action needs separate access and confirmation. Nothing was sent or changed.",
      );
      return;
    }
    if (
      !isCreation(text) &&
      s?.kind === "room" &&
      /\b(captions?|subtitles?|transcripts?|chapters?|lecture|course|timeline|interesting sections|highlights?|cooldown|dual.video|side.by.side|compare.*video|video comparison)\b/i.test(
        text,
      )
    ) {
      patchItem(s.id, { data: { ...s.data, query: text } });
      answer(
        /dual.video|side.by.side|compare.*video|video comparison/i.test(text)
          ? "Select two local videos. Both start muted."
          : /cooldown/i.test(text)
            ? "Test the request limit before applying it."
            : "Use an authorized caption file for this track. The timeline covers spoken content only.",
      );
      return;
    }
    if (/^undo\b/i.test(text)) {
      undo();
      return;
    }
    if (/^redo\b/i.test(text)) {
      undo(true);
      return;
    }
    if (/^(remember|forget)\b/i.test(text)) {
      const memory = /^forget/i.test(text)
        ? ""
        : text.replace(/^remember (that )?/i, "");
      commit({
        ...p,
        memory,
        compact: memory ? /compact/i.test(memory) || p.compact : false,
      });
      answer(
        memory
          ? "Saved for this workspace."
          : "Cleared the workspace preference.",
      );
      return;
    }
    if (
      !isCreation(text) &&
      s &&
      ["note", "checklist"].includes(s.kind) &&
      /\b(tasks?|checklist|markdown|source|switch back)\b/i.test(text)
    ) {
      const mode =
        /source|markdown|back/i.test(text) &&
        !/into (?:a )?checklist/i.test(text)
          ? "Source"
          : "Tasks";
      patchItem(s.id, { data: { ...s.data, mode } });
      answer(
        mode === "Tasks"
          ? "Showing task controls for the same lines."
          : "Showing Markdown source.",
      );
      return;
    }
    if (
      s &&
      /^(?:make a )?(copy|duplicate)(?: of)?(?: this| it| that)?(?: tool| form| item)?[.!]?$/i.test(
        text,
      )
    ) {
      edit({ draft: "" }, false);
      copyItem(s);
      return;
    }
    if (
      /^(?:(?:switch to|use|make (?:it|this)|enable) )?(darker|lighter|dark mode|light mode)[.!]?$/i.test(
        text,
      )
    ) {
      if (t.selected.length > 1) {
        answer("Select one tool to change its appearance.");
        return;
      }
      const theme = /light/i.test(text) ? "light" : "dark";
      if (s) patchItem(s.id, { theme });
      else commit({ ...live.current!, theme });
      answer(
        "Applied " + theme + " theme to " + (s?.title || "workspace") + ".",
      );
      return;
    }
    if (
      !isCreation(text) &&
      s?.data.original &&
      /add|change|edit|remove|responses/i.test(text)
    ) {
      answer(
        "Edit the values in place. To change field types, edit the original JSON.",
      );
      return;
    }
    if (
      s &&
      ["note", "checklist"].includes(s.kind) &&
      action === "form" &&
      /\b(convert|turn|this|from)\b/i.test(text)
    ) {
      const labels = String(s.data.body || "")
        .split(/\r?\n/)
        .map((l) => l.replace(/^[-*#\s]+/, "").trim())
        .filter(Boolean);
      if (!labels.length || labels.length > 40) {
        answer("Choose a document with one to 40 field labels, one per line.");
        return;
      }
      edit({ draft: "" }, false);
      add(
        "form",
        {
          code: encode(
            labels.map((label, i) =>
              field(
                "line" + i,
                label.slice(0, 160),
                /email/i.test(label)
                  ? "email"
                  : /date/i.test(label)
                    ? "date"
                    : /amount|count|number/i.test(label)
                      ? "number"
                      : "text",
              ),
            ),
          ),
        },
        s.id,
        "Form from " + s.title,
      );
      return;
    }
    const editable =
      s && !s.data.original && ["form", "generated"].includes(s.kind);
    if (
      editable &&
      /^(?:(?:show(?: me)?|view|open|list) )?(?:(?:my|the|all|form|this form's) )?(?:responses|submissions)(?: (?:for|to) this form)?$/i.test(
        operation,
      )
    ) {
      edit({ draft: "" }, false);
      add("responses", {}, s.id);
      return;
    }
    if (
      editable &&
      /^(?:(?:can|does|will) (?:this|the) form (?:take|accept|collect|process|support)|(?:accept|collect|process|enable|connect)) (?:online )?payments?\b/i.test(
        operation,
      )
    ) {
      answer(
        "This form collects responses only. Payment processing requires a separate merchant account.",
      );
      return;
    }
    const editing =
      editable && refersToSelection(text) && !text.startsWith("/");
    if (editing && p.model !== "Local" && action !== "calculator") {
      if (t.selected.length !== 1) {
        answer("Select just one tool to update.");
        return;
      }
      void generate(text, p, t, s);
      return;
    }
    if (s && editable && editing && p.model === "Local") {
      if (
        /(?:question|field) (?:one|two|three|four|five|\d+) (?:to|into) (?:multiple choice|a choice)/i.test(
          text,
        )
      ) {
        const order = text.toLowerCase().match(/(?:question|field) (\w+)/)![1],
          index =
            Number(order) ||
            ["", "one", "two", "three", "four", "five"].indexOf(order);
        const list = readProgram(String(s.data.code || ""));
        const block = list.filter((b) => b.type === "Field")[index - 1];
        if (!block || list.some((b) => b.type === "Formula")) {
          answer("Check the question number and any dependent calculations.");
          return;
        }
        const values = { ...(s.data.values || {}) } as Record<string, string>;
        const options = [
          ...new Set([values[block.id], "Yes", "No"].filter(Boolean)),
        ].join("|");
        if (options.length > 700) {
          answer("Shorten the current answer before converting it.");
          return;
        }
        block.props = {
          ...block.props,
          control: undefined,
          kind: "choice",
          options,
        };
        patchItem(s.id, { data: { ...s.data, code: encode(list) } });
        answer(
          "Changed question " + index + ". Edit the options under Fields.",
        );
        return;
      }

      const base = String(s.data.code || "");
      if (/^add\b/i.test(text)) {
        const extra = designedField(text, "f" + uid().slice(0, 8));
        if (extra) {
          const list = readProgram(base);
          if (list.length >= 40) {
            answer("This tool already has 40 blocks.");
            return;
          }
          patchItem(s.id, {
            data: { ...s.data, code: encode([...list, extra]) },
          });
          answer("Added " + extra.props.label + ". Existing answers retained.");
          return;
        }
      }
      const match = text.match(/add (?:a |an )?(.+?) (?:field|question)\b/i);
      if (match) {
        const label = match[1].slice(0, 110);
        const list = readProgram(base);
        if (list.length < 40) {
          patchItem(s.id, {
            data: {
              ...s.data,
              code: encode([
                ...list,
                field(
                  "f" + uid().slice(0, 8),
                  label,
                  /email/i.test(label) ? "email" : "text",
                  /required/i.test(label),
                ),
              ]),
            },
          });
          answer("Field added. Existing answers retained.");
        }
        return;
      }
    }
    if (
      p.model === "Local" &&
      /^(?:use|add|show|create|make|apply|render)\b/i.test(text)
    ) {
      const custom = designedField(text, "entry");
      if (
        custom &&
        (!/\b(form|registration|application|survey)\b/i.test(text) ||
          /react bits/i.test(text))
      ) {
        edit({ draft: "", answer: undefined }, false);
        add(
          "generated",
          { code: encode([custom]) },
          undefined,
          custom.props.label,
        );
        return;
      }
      const effect = requestedEffect(text);
      if (
        effect &&
        (text.match(/["“]([^"”]{1,100})["”]/) || /react bits/i.test(text))
      ) {
        const title = text.match(/["“]([^"”]{1,100})["”]/)?.[1] || effect;
        edit({ draft: "", answer: undefined }, false);
        add(
          "generated",
          { code: designProgram(effect, title) },
          undefined,
          title,
        );
        return;
      }
    }
    if (
      s?.data.board &&
      (!isCreation(text) || /^draft\b/i.test(text)) &&
      action !== "generate" &&
      !/^(?:build|create|make|design|generate)\b/i.test(text)
    ) {
      if (
        p.model !== "Local" &&
        /^(add|insert|include|move|reorder|rearrange|append)\b/i.test(
          operation,
        ) &&
        /\b(columns?|fields?)\b/i.test(text)
      ) {
        const board = s.data.board as BoardData;
        if (
          t.selected.length !== 1 ||
          board.columns.length > 20 ||
          board.columns.some((k) => k.length > 80 || k.includes("|"))
        ) {
          answer(
            "Select one table with up to 20 short column names. You can also edit fields in the table.",
          );
          return;
        }
        void generate(text, p, t, s);
        return;
      }
      const response = boardCommand(s.data.board as BoardData, text);
      if (response) {
        if (response.data)
          patchItem(s.id, { data: { ...s.data, board: response.data } });
        answer(response.answer);
        return;
      }
      if (/chart|graph/i.test(text)) {
        edit({ draft: "" }, false);
        add("chart", {}, s.id);
        return;
      }
    }
    const localWhy =
      t.calc &&
      t.answer === String(t.calc.value) &&
      /^why(?:\s+(?:is (?:it|that|this)|did|still|does|is the (?:answer|result))\b|[?.!]*$)/i.test(
        text,
      );
    if (
      action === "explain" &&
      !s &&
      /^what(?: is|'s) (this|that|it)[?!.]*$/i.test(text) &&
      !t.context
    ) {
      answer("Select an item or attach a file so I know what you mean.");
      return;
    }
    const directTool =
      isDirectToolRequest(text) &&
      [
        "note",
        "checklist",
        "room",
        "files",
        "studio",
        "scene",
        "mail",
        "pages",
      ].includes(action);
    const promote =
      action === "calculator" &&
      !!t.calc &&
      (!s || t.answer === String(t.calc.value)) &&
      /\b(it|them|those|these|that|this|numbers)\b/i.test(text);
    const generative = !promote && !localWhy && shouldGenerate(text, action);
    if (p.model !== "Local" && generative) {
      const prior =
        t.context &&
        t.answer === t.context.reply &&
        /\b(that|it|this|those|them|more|continue|instead|expand|why|also|shorter|longer)\b/i.test(
          text,
        )
          ? "\nPrevious exchange for context only: " + JSON.stringify(t.context)
          : "";
      void generate(
        text +
          (text.length + prior.length <= (guest.active ? 1200 : 4000)
            ? prior
            : ""),
        p,
        t,
      );
      return;
    }
    if (
      action === "generate" ||
      action === "unknown" ||
      (generative &&
        p.model === "Local" &&
        !localWhy &&
        !directTool &&
        !(action === "explain" && s && /\b(this|that|it)\b/i.test(text)))
    ) {
      edit(
        {
          draft: text,
          retryText: text,
          answer:
            "Local mode handles arithmetic and your saved tools. Choose AI to work on this request.",
        },
        false,
      );
      return;
    }
    if (action === "explain") {
      if (t.calc && localWhy)
        answer(
          t.calc.parts?.[1] === "+" && Number(t.calc.parts[2]) === 0
            ? "Adding zero leaves " + t.calc.value + " unchanged."
            : t.calc.expression + " equals " + t.calc.value + ".",
        );
      else if (/\b(this|that|it)\b/i.test(text))
        answer(
          s
            ? s.title +
                " is a " +
                (limits[s.kind]?.[0] ?? "Unsupported tool").toLowerCase() +
                (s.source
                  ? " linked to " +
                    t.items.find((i) => i.id === s.source)?.title
                  : " on " + t.title) +
                "."
            : "Select an item or attach a file so I know what you mean.",
        );
      else
        answer(
          "Choose a model for open-ended questions. Local mode handles calculations and your loaded data.",
        );
      return;
    }
    edit({ draft: "", answer: undefined }, false);
    if (action === "calculator" && t.calc && promote) {
      add(action, { expression: t.calc.expression });
      return;
    }
    if (action === "pin" && t.answer) {
      add("note", { body: t.answer }, undefined, "Pinned answer");
      return;
    }
    if (action === "pin") {
      answer("Ask a question first, then pin its answer.");
      return;
    }
    if (action === "form" || action === "calculator") {
      edit(
        {
          draft: text,
          retryText: text,
          answer: "Choose an AI model to create a custom interface.",
        },
        false,
      );
      return;
    }
    add(action, { query: text });
  }
  function begin(e: Point, id?: string, size?: boolean) {
    if ((e.button !== 0 && e.button !== 1) || focus || mode === "Present")
      return;
    if ((e.target as HTMLElement).closest("button,input,textarea,select,a"))
      return;
    const p = live.current!,
      t = active(p),
      i = t.items.find((a) => a.id === id);
    if (id && i?.locked) return;
    if (id && e.shiftKey) {
      edit(
        {
          selected: t.selected.includes(id)
            ? t.selected.filter((v) => v !== id)
            : [...t.selected, id],
        },
        false,
      );
      return;
    }
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const target = pan || space.current ? undefined : id;
    // A fitted card uses responsive CSS geometry. Release it at its visible bounds.
    let project = p;
    const el = plane.current;
    const fitted = el?.querySelector(".refit:not([hidden]) > article");
    if (el && fitted && t.items.length === 1) {
      const rect = fitted.getBoundingClientRect();
      const origin = el.getBoundingClientRect();
      const item = { ...t.items[0], w: rect.width, h: rect.height };
      project = {
        ...p,
        tabs: p.tabs.map((tab) =>
          tab.id !== t.id
            ? tab
            : {
                ...tab,
                z: 1,
                x: rect.left - origin.left - item.x,
                y: rect.top - origin.top - item.y,
                items: [item],
              },
        ),
      };
    }
    drag.current = {
      original: p,
      startX: e.clientX,
      startY: e.clientY,
      id: target,
      project,
      size,
    };
  }
  function moving(e: Point, finish = false) {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.startX,
      dy = e.clientY - d.startY,
      old = active(d.project),
      id = d.id;
    if (Math.abs(dx) + Math.abs(dy) < 3) {
      if (finish) {
        drag.current = null;
        setProject(d.original);
        if (id && !old.selected.includes(id)) edit({ selected: [id] }, false);
      }
      return;
    }
    const ids = id ? (old.selected.includes(id) ? old.selected : [id]) : [];
    const group = id ? old.items.find((i) => i.id === id)?.group : undefined;
    const data = id
      ? {
          selected: ids,
          items: old.items.map((i) =>
            i.locked || !(ids.includes(i.id) || (group && group === i.group))
              ? i
              : d.size
                ? {
                    ...i,
                    w: Math.max(280, i.w + dx / old.z),
                    h: Math.max(170, i.h + dy / old.z),
                  }
                : { ...i, x: i.x + dx / old.z, y: i.y + dy / old.z },
          ),
        }
      : {
          x: old.x + dx,
          y: old.y + dy,
          selected: dx || dy ? old.selected : [],
        };
    const p = live.current!,
      next = {
        ...p,
        tabs: p.tabs.map((t) =>
          t.id === old.id
            ? {
                ...t,
                x: old.x,
                y: old.y,
                z: old.z,
                ...data,
                fitItem: undefined,
              }
            : t,
        ),
      };
    if (finish) {
      drag.current = null;
      commit(next, !!(id && (dx || dy)), undefined, d.original);
    } else setProject(next);
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      if (e.key === "Escape") {
        if (menu) {
          showMenu(null, true);
        } else {
          setFocus("");
          setMode("Work");
        }
        return;
      }
      if (
        !menu &&
        !(e.target as HTMLElement)?.closest(
          "input,textarea,select,[contenteditable]",
        )
      ) {
        if (e.key === "?") {
          e.preventDefault();
          showMenu("help");
          return;
        }
        if (mode === "Present" && ["ArrowLeft", "ArrowRight"].includes(e.key)) {
          e.preventDefault();
          stepSlide(e.key === "ArrowRight" ? 1 : -1);
          return;
        }
      }
      if (menu || mode === "Present") return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openPrompt();
        return;
      }
      if (
        (e.target as HTMLElement)?.closest(
          "input,textarea,select,[contenteditable]",
        ) ||
        !live.current
      )
        return;
      if (e.code === "Space") {
        space.current = true;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undo(e.shiftKey);
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tab = active(live.current);
      if (e.key === "0" && tab.items.length && !focus) zoom();
      if (e.key === "Delete" && selected(tab) && !e.repeat) {
        showMenu("item");
        setConfirmRemoveItem(true);
      }
    };
    const release = (e: Event) => {
      if (e instanceof KeyboardEvent && e.code !== "Space") return;
      space.current = false;
    };
    // The picker owns Escape even if a resize moved focus outside the panel.
    const dismissPicker = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      showMenu(null, true);
    };
    if (menu === "model")
      window.addEventListener("keydown", dismissPicker, true);
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", release);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("keydown", dismissPicker, true);
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", release);
      window.removeEventListener("blur", release);
    };
  });
  useEffect(() => {
    if (project?.active)
      document
        .getElementById("tab-" + project.active)
        ?.parentElement?.scrollIntoView({
          inline: "nearest",
          block: "nearest",
        });
  }, [project?.active]);
  useEffect(() => {
    if (confirmRemoveItem)
      drawerRef.current
        ?.querySelector<HTMLButtonElement>(".confirm-row .ghost")
        ?.focus();
  }, [confirmRemoveItem]);
  const updateFit = useEffectEvent((x: number, y: number) =>
    edit({ x, y, z: 1 }, false),
  );
  // Measure the actual remaining canvas after the welcome composer docks.
  useEffect(() => {
    const el = plane.current;
    if (!el || !fitItem) return;
    const resize = new ResizeObserver(() => {
      const p = live.current;
      if (
        !p ||
        drag.current ||
        innerHeight <= 500 ||
        el.clientWidth <= 720 ||
        el.clientHeight < 180 ||
        document.documentElement.style.getPropertyValue("--air-height")
      )
        return;
      const t = active(p),
        i = t.items[0];
      if (
        t.items.length !== 1 ||
        i.id !== fitItem ||
        el.closest(".present,.focused")
      )
        return;
      const w = Math.min(i.w, el.clientWidth - 24),
        h = Math.min(fittedHeight(i), el.clientHeight - 24);
      const x = Math.round((el.clientWidth - w) / 2 - i.x),
        y = Math.round((el.clientHeight - h) / 2 - i.y);
      if (t.x !== x || t.y !== y || t.z !== 1) updateFit(x, y);
    });
    resize.observe(el);
    return () => resize.disconnect();
  }, [fitItem, project?.active]);
  if (!project)
    return (
      <main className="boot">
        <LatticeLoader
          label={fault || "Opening workspace…"}
          status={fault ? "error" : "working"}
          errorLabel={fault}
          pattern="orbit"
          color="var(--link)"
        />
      </main>
    );
  const p = project,
    t = active(p),
    s = selected(t),
    streaming = !!run && runTab === t.id,
    blank = !t.items.length,
    light = p.theme === "light",
    colors = air(p.theme),
    accentHex = colors.action,
    baseHex = colors.selected,
    inkHex = colors.ink;
  const saveTone =
    save === "Saving…"
      ? "accent"
      : save === "Saved locally"
        ? "ok"
        : save === "Unsaved"
          ? "bad"
          : "muted";
  const saveStatus =
    save === "Saving…"
      ? "running"
      : save === "Saved locally"
        ? "done"
        : save === "Unsaved"
          ? "failed"
          : "pending";
  const toggle = (m: Menu) => showMenu(menu === m ? null : m, menu === m);
  const highlight =
    focus || (mode === "Present" ? s?.id || t.items[0]?.id : "");
  function stepSlide(delta: number) {
    const items = t.items;
    if (!items.length) return;
    const index = items.findIndex((item) => item.id === highlight);
    edit(
      { selected: [items[(index + delta + items.length) % items.length].id] },
      false,
    );
    setFocus("");
  }
  function locate(id: string) {
    const item = t.items.find((it) => it.id === id);
    if (!item) return;
    const { w, h } = viewport();
    const z = clamp(Math.min(1, (w - 24) / item.w, (h - 24) / item.h), 0.15, 1);
    edit(
      {
        selected: [id],
        fitItem: undefined,
        z,
        x: w / 2 - (item.x + item.w / 2) * z,
        y: h / 2 - (item.y + item.h / 2) * z,
      },
      false,
    );
  }
  const modes = [
    ["Work", PanelTop],
    ["Wiring", Workflow],
    ["Present", MonitorPlay],
  ] as const;
  const objectNeedle = objectFilter.trim().toLowerCase();
  const filteredObjects = t.items.filter(
    (i) =>
      !objectNeedle ||
      i.title.toLowerCase().includes(objectNeedle) ||
      (limits[i.kind]?.[0] ?? "Unsupported tool")
        .toLowerCase()
        .includes(objectNeedle),
  );
  function trapDrawerTab(e: React.KeyboardEvent<HTMLElement>) {
    if (
      e.key === "Escape" &&
      !e.defaultPrevented &&
      !e.nativeEvent.isComposing
    ) {
      e.preventDefault();
      e.stopPropagation();
      showMenu(null, true);
      return;
    }
    if (
      menu === "model" &&
      ["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)
    ) {
      const choices = Array.from(
        e.currentTarget.querySelectorAll<HTMLButtonElement>(".model-option"),
      );
      const current = choices.indexOf(e.target as HTMLButtonElement);
      const next =
        e.key === "Home"
          ? 0
          : e.key === "End"
            ? choices.length - 1
            : (current + (e.key === "ArrowDown" ? 1 : -1) + choices.length) %
              choices.length;
      e.preventDefault();
      choices[next]?.focus();
      return;
    }
    if (e.key !== "Tab") return;
    const panel = drawerRef.current;
    if (!panel) return;
    const focusable = Array.from(
      panel.querySelectorAll<HTMLElement>(
        'a[href], summary, button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((el) => el.offsetParent !== null);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
  const welcome = blank && !streaming && t.answer === undefined;
  const historyControls = (
    <div className="history-actions row">
      <Btn name="Undo" disabled={!canUndo} onClick={() => undo()}>
        <Undo2 aria-hidden="true" />
      </Btn>
      <Btn name="Redo" disabled={!canRedo} onClick={() => undo(true)}>
        <Redo2 aria-hidden="true" />
      </Btn>
    </div>
  );
  const draftTheme =
    t.items.find((i) => i.id === draftTarget)?.theme || p.theme;
  const folded = minimized && !blank && !streaming && t.answer === undefined;
  const workspaceNode = (
    <AirScope theme={p.theme}>
      <main
        data-theme={p.theme}
        className={
          "workspace " +
          (p.compact ? "compact " : "") +
          (blank ? "empty " : "") +
          (highlight ? "focused " : "") +
          (mode === "Present" ? "present" : "")
        }
      >
        <div
          className="workspace-body"
          inert={!!menu}
          style={{
            backgroundPosition: blank ? "center" : t.x + "px " + t.y + "px",
            backgroundSize: blank
              ? "100% 100%"
              : 24 * t.z + "px " + 24 * t.z + "px",
          }}
        >
          <header className="top">
            <button
              type="button"
              className="project ghost"
              aria-label={product + " · " + (p.name || "Workspace")}
              aria-haspopup="dialog"
              aria-expanded={menu === "tabs"}
              onClick={() => toggle("tabs")}
            >
              <span className="brand row" aria-hidden="true">
                <InfinityMark small />
                <span>{product}</span>
              </span>
              <span className="project-label">{p.name || "Workspace"}</span>
              <ChevronDown aria-hidden="true" />
            </button>
            <div className="tabs">
              <div
                role="tablist"
                aria-label="Canvas tabs"
                onKeyDown={(e) => {
                  const tabs = Array.from(
                    e.currentTarget.querySelectorAll<HTMLButtonElement>(
                      '[role="tab"]',
                    ),
                  );
                  const index = tabs.indexOf(e.target as HTMLButtonElement);
                  if (e.key === "Delete") {
                    e.stopPropagation();
                    if (index >= 0 && !e.repeat) closeTab(p.tabs[index].id);
                    return;
                  }
                  if (index < 0) return;
                  const next = {
                    ArrowLeft: (index - 1 + tabs.length) % tabs.length,
                    ArrowRight: (index + 1) % tabs.length,
                    Home: 0,
                    End: tabs.length - 1,
                  }[e.key];
                  if (next === undefined) return;
                  e.preventDefault();
                  tabs[next].focus();
                  switchTab(p.tabs[next].id);
                }}
              >
                {p.tabs.map((tab, index) => (
                  <div className="canvas-tab" role="presentation" key={tab.id}>
                    <button
                      type="button"
                      role="tab"
                      aria-label={tab.title || "Canvas " + (index + 1)}
                      id={"tab-" + tab.id}
                      aria-controls={"panel-" + tab.id}
                      aria-selected={tab.id === p.active}
                      tabIndex={tab.id === p.active ? 0 : -1}
                      className="ghost"
                      title={tab.title || "Canvas " + (index + 1)}
                      onClick={() => {
                        if (tab.id !== p.active) switchTab(tab.id);
                      }}
                      onDoubleClick={() => toggle("tabs")}
                    >
                      <PanelTop aria-hidden="true" />
                      <span>{tab.title || "Canvas " + (index + 1)}</span>
                      {p.tabs.length > 1 &&
                        /^Canvas [0-9]+$/.test(tab.title) && (
                          <span className="tab-number" aria-hidden="true">
                            {tab.title.slice(7)}
                          </span>
                        )}
                    </button>
                    {p.tabs.length > 1 && (
                      <button
                        type="button"
                        className="ghost tab-close"
                        aria-label={
                          "Close " + (tab.title || "Canvas " + (index + 1))
                        }
                        title={
                          running && runTab === tab.id
                            ? "Stop generation before closing"
                            : "Close tab"
                        }
                        disabled={running && runTab === tab.id}
                        onClick={() => closeTab(tab.id)}
                      >
                        <X aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <Btn name="New tab" onClick={() => newTab()}>
                <Plus aria-hidden="true" />
              </Btn>
              {!blank && <div className="small-history">{historyControls}</div>}
            </div>
            <div className="row utilities">
              <small className="saved" aria-live="polite" data-tone={saveTone}>
                {bitsEnabled ? (
                  <StatusMark
                    status={saveStatus}
                    label={null}
                    size={14}
                    color="var(--muted)"
                    doneColor="var(--accent)"
                    errorColor="var(--bad)"
                    strike={false}
                  />
                ) : (
                  <Check aria-hidden="true" />
                )}
                {save}
              </small>
              <Btn name="Saved exports" onClick={() => toggle("artifacts")}>
                <FolderOpen aria-hidden="true" />
              </Btn>
              <Btn name="Activity" onClick={() => toggle("activity")}>
                <Activity aria-hidden="true" />
              </Btn>
              {blank && (
                <Btn name="Canvas help" onClick={() => showMenu("help")}>
                  ?
                </Btn>
              )}
              <Btn name="Settings" onClick={() => toggle("settings")}>
                <Settings2 aria-hidden="true" />
              </Btn>
              <Btn
                name="Toggle theme"
                className="theme-toggle"
                wrapClassName="theme-toggle"
                onClick={() =>
                  commit({ ...live.current!, theme: light ? "dark" : "light" })
                }
              >
                {light ? (
                  <Moon aria-hidden="true" />
                ) : (
                  <Sun aria-hidden="true" />
                )}
              </Btn>
            </div>
          </header>
          <div className="canvas-actions" inert={blank}>
            <aside className="rail row" aria-label="Workspace tools">
              <Btn
                name="Select"
                pressed={!pan}
                side="bottom"
                wrapClassName="rail-secondary"
                onClick={() => setPan(false)}
              >
                <MousePointer2 aria-hidden="true" />
              </Btn>
              <Btn
                name="Pan"
                pressed={pan}
                side="bottom"
                wrapClassName="rail-secondary"
                onClick={() => setPan(!pan)}
              >
                <Hand aria-hidden="true" />
              </Btn>
              <hr className="rail-divider rail-secondary" />
              <Btn
                name="Objects"
                pressed={menu === "objects"}
                side="bottom"
                wrapClassName="rail-primary"
                onClick={() => toggle("objects")}
              >
                <Layers aria-hidden="true" />
              </Btn>
            </aside>
            <nav className="modes" aria-label="Workspace mode">
              {modes.map(([name, Icon]) => (
                <button
                  type="button"
                  className="ghost"
                  key={name}
                  aria-label={name}
                  title={
                    {
                      Work: "Move, resize and edit tools",
                      Wiring: "Trace links between tools",
                      Present: "Show one tool at a time",
                    }[name]
                  }
                  aria-pressed={mode === name}
                  onClick={() => {
                    setMode(name);
                    setFocus("");
                    if (name === "Wiring") requestAnimationFrame(() => zoom());
                  }}
                >
                  <Icon aria-hidden="true" />
                  <span>{name}</span>
                </button>
              ))}
              <button
                type="button"
                className="ghost guide-trigger"
                aria-label="Canvas help"
                title="Canvas help (?)"
                onClick={() => showMenu("help")}
              >
                ?
              </button>
            </nav>

            <div className="view-actions row">
              <div className="zoom-actions row">
                <Btn
                  name="Zoom out"
                  wrapClassName="zoom-step"
                  side="bottom"
                  onClick={() => zoom(t.z / 1.2)}
                >
                  <Minus aria-hidden="true" />
                </Btn>
                <button
                  type="button"
                  className="ghost percent"
                  aria-label="Reset zoom to 100%"
                  onClick={() => zoom(1)}
                >
                  {Math.round(t.z * 100)}%
                </button>
                <Btn
                  name="Zoom in"
                  wrapClassName="zoom-step"
                  side="bottom"
                  onClick={() => zoom(t.z * 1.2)}
                >
                  <Plus aria-hidden="true" />
                </Btn>
                <Btn name="Fit canvas" side="bottom" onClick={() => zoom()}>
                  <Maximize aria-hidden="true" />
                </Btn>
              </div>

              {historyControls}
            </div>
          </div>
          <div
            ref={plane}
            className={"plane " + (pan ? "pan" : "")}
            onPointerDown={(e) => {
              if (menu) showMenu(null);
              if (e.target === e.currentTarget || pan || space.current)
                begin(e);
            }}
            onPointerMove={(e) => moving(e)}
            onPointerUp={(e) => moving(e, true)}
            onPointerCancel={() => {
              drag.current = null;
              setProject(live.current);
            }}
            onWheel={(e) => {
              if (e.target === e.currentTarget && !highlight)
                zoom(t.z * Math.exp(-e.deltaY * 0.001));
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const id = e.dataTransfer.getData("application/omni-remote");
              if (t.items.some((i) => i.id === id && i.kind === "room"))
                add("remote", {}, id);
            }}
          >
            {p.tabs.map((a) => (
              <div
                key={a.id}
                className={
                  a.items.length === 1 &&
                  a.fitItem === a.items[0].id &&
                  !highlight
                    ? "world refit"
                    : "world"
                }
                role="tabpanel"
                id={"panel-" + a.id}
                aria-labelledby={"tab-" + a.id}
                hidden={a.id !== p.active}
                style={{
                  transform: highlight
                    ? "none"
                    : "translate(" +
                      a.x +
                      "px," +
                      a.y +
                      "px) scale(" +
                      a.z +
                      ")",
                }}
              >
                {mode === "Wiring" &&
                  a.items.map((i) => {
                    const b = a.items.find((k) => k.id === i.source);
                    return (
                      b && (
                        <svg className="wire" key={i.id} aria-hidden="true">
                          <path
                            d={
                              "M" +
                              (b.x + b.w) +
                              " " +
                              (b.y + b.h / 2) +
                              " C " +
                              (b.x + b.w + 52) +
                              " " +
                              (b.y + b.h / 2) +
                              " " +
                              (i.x - 52) +
                              " " +
                              (i.y + i.h / 2) +
                              " " +
                              i.x +
                              " " +
                              (i.y + i.h / 2)
                            }
                          />
                        </svg>
                      )
                    );
                  })}
                {a.items.map((i) => {
                  const source = a.items.find((k) => k.id === i.source);
                  const chosen = a.selected.includes(i.id);
                  return (
                    <article
                      key={i.id}
                      data-id={i.id}
                      data-theme={i.theme || p.theme}
                      hidden={!!highlight && highlight !== i.id}
                      aria-label={i.title}
                      className={chosen ? "chosen" : ""}
                      style={{
                        left: i.x,
                        top: i.y,
                        width:
                          a.items.length === 1 &&
                          a.fitItem === i.id &&
                          !highlight
                            ? Math.max(i.w, limits[i.kind][1])
                            : i.w,
                        height:
                          a.items.length === 1 &&
                          a.fitItem === i.id &&
                          !highlight
                            ? fittedHeight(i)
                            : i.h,
                        zIndex: chosen ? 3 : 1,
                      }}
                      onPointerDown={(e) => {
                        if (
                          !chosen &&
                          (e.target as HTMLElement).closest(".content")
                        )
                          changeTab((o) => ({ ...o, selected: [i.id] }), false);
                      }}
                      onFocus={() => {
                        if (!chosen && a.id === p.active)
                          edit({ selected: [i.id] }, false);
                      }}
                    >
                      <div
                        className="handle"
                        onPointerDown={(e) => begin(e, i.id)}
                        onDoubleClick={() => setFocus(focus ? "" : i.id)}
                      >
                        <ItemGlyph item={i} />
                        <b>{i.title}</b>
                        {i.locked && (
                          <span
                            className="status-chip drawer-badge"
                            data-tone="warn"
                            aria-label="Locked"
                          >
                            <Lock aria-hidden="true" />
                          </span>
                        )}
                        <div className="handle-actions row">
                          {source?.kind === "monid" &&
                            mode === "Work" &&
                            !focus && (
                              <Btn
                                name="Explore search results"
                                onClick={() => locate(source.id)}
                              >
                                <Workflow aria-hidden="true" />
                              </Btn>
                            )}
                          <Btn
                            name="Focus"
                            pressed={focus === i.id}
                            onClick={() => setFocus(focus ? "" : i.id)}
                          >
                            <Focus aria-hidden="true" />
                          </Btn>
                          <Btn
                            name="Tool options"
                            onClick={() => {
                              edit({ selected: [i.id] }, false);
                              toggle("item");
                            }}
                          >
                            <Ellipsis aria-hidden="true" />
                          </Btn>
                          <Btn
                            name={"Remove " + i.title}
                            onClick={() => {
                              edit({ selected: [i.id] }, false);
                              showMenu("item");
                              setConfirmRemoveItem(true);
                            }}
                          >
                            <X aria-hidden="true" />
                          </Btn>
                        </div>
                      </div>
                      {mode === "Wiring" && (
                        <div className="binding">
                          {source ? (
                            <button
                              type="button"
                              onClick={() => locate(source.id)}
                            >
                              From {source.title} ↗
                            </button>
                          ) : (
                            "Source · " + i.kind
                          )}
                          {a.items
                            .filter((target) => target.source === i.id)
                            .map((target) => (
                              <button
                                key={target.id}
                                type="button"
                                onClick={() => locate(target.id)}
                              >
                                To {target.title} ↗
                              </button>
                            ))}
                          {!source &&
                            !a.items.some(
                              (target) => target.source === i.id,
                            ) && (
                              <button
                                type="button"
                                onClick={() => showMenu("help")}
                              >
                                How to link
                              </button>
                            )}
                        </div>
                      )}
                      <div className="content">
                        <AirScope theme={i.theme || p.theme}>
                          <Tools
                            item={i}
                            source={source}
                            answer={answer}
                            compose={(context) => {
                              const tab = active(live.current!);
                              if (tab.clarification || pending.current)
                                return "Finish the current request first.";
                              const draft =
                                tab.draft.trim() ||
                                "Summarize the evidence and suggest a next step.";
                              const next =
                                draft +
                                sourceMarker +
                                context.replace(
                                  /\nClarification requested:/gi,
                                  " Clarification requested:",
                                );
                              if (next.length > (guest.active ? 1200 : 4000))
                                return "Select fewer results or shorten the draft.";
                              edit(
                                {
                                  draft: next,
                                  answer: undefined,
                                  selected: [],
                                },
                                false,
                              );
                              openPrompt();
                              return "Review the draft before sending it to your model.";
                            }}
                            patch={(delta, linked) => {
                              const id = linked ? i.source : i.id;
                              const current = live.current?.tabs
                                .find((o) => o.id === a.id)
                                ?.items.find((o) => o.id === id);
                              if (current)
                                patchItem(
                                  current.id,
                                  { data: { ...current.data, ...delta } },
                                  true,
                                  a.id,
                                );
                            }}
                            add={(kind, data, link, title) =>
                              add(kind, data, link, title, a.id)
                            }
                          />
                        </AirScope>
                      </div>
                      <div
                        className="grip"
                        aria-hidden="true"
                        onPointerDown={(e) => begin(e, i.id, true)}
                      >
                        <GripVertical />
                      </div>
                    </article>
                  );
                })}
              </div>
            ))}
          </div>

          {blank && (canUndo || canRedo) && historyControls}
          <div className="dock" data-folded={folded}>
            {welcome && (
              <div className="welcome">
                <h1 className="hero-title">What would you like to make?</h1>
              </div>
            )}
            {streaming && (
              <div
                aria-label="Live preview"
                className="response row stream"
                data-editing={!!draftTarget}
                data-theme={draftTheme}
              >
                <div>
                  <div className="row stream-header">
                    <StatusMark
                      status="running"
                      label={null}
                      size={20}
                      color="var(--accent)"
                      strike={false}
                    />
                    <span role="status">
                      <ThoughtLine
                        label={
                          preview
                            ? draftTarget
                              ? "Previewing changes"
                              : "Building on canvas"
                            : partialText
                              ? "Writing"
                              : "Preparing your canvas"
                        }
                        working
                        steps={[]}
                        glyph="none"
                        showTimer={false}
                      />
                    </span>
                    <small className="stream-meta">
                      {run} · {elapsed}s
                    </small>
                  </div>
                  {progress.total > 0 && (
                    <div className="stream-progress">
                      <progress
                        aria-label="Validated blocks"
                        value={progress.ready}
                        max={progress.total}
                      />
                      <small>
                        {progress.ready} of {progress.total} ready
                      </small>
                    </div>
                  )}
                  {draftTarget && progress.ready > 0 && !progress.total && (
                    <small className="edit-progress">
                      {progress.ready}{" "}
                      {progress.ready === 1
                        ? "block updated"
                        : "blocks updated"}{" "}
                      in preview
                    </small>
                  )}
                  {preview && (
                    <Suspense fallback={null}>
                      <AirScope theme={draftTheme}>
                        <DraftFields
                          key={draftMode}
                          previous={
                            draftTarget
                              ? String(
                                  t.items.find((i) => i.id === draftTarget)
                                    ?.data.code || "",
                                )
                              : undefined
                          }
                          values={previewInputs}
                          update={draftMode ? updatePreviewInputs : undefined}
                          code={preview}
                        />
                      </AirScope>
                    </Suspense>
                  )}
                  {partialText && (
                    <p className="stream-copy" aria-hidden="true">
                      {partialText}
                    </p>
                  )}
                </div>
              </div>
            )}
            {review?.tab === t.id && !streaming && (
              <div className="response answer-bar" role="alert">
                <div className="answer-body">
                  <strong>
                    Review changes to{" "}
                    {t.items.find((i) => i.id === review.id)?.title ||
                      "this item"}
                  </strong>
                  <p>
                    Applying this edit changes required fields or clears saved
                    answers for {review.labels.join(", ")}.
                  </p>
                  <div className="reply-options">
                    <button type="button" onClick={() => resolveReview(false)}>
                      Keep current version
                    </button>
                    <button type="button" onClick={() => resolveReview(true)}>
                      Apply changes
                    </button>
                  </div>
                </div>
              </div>
            )}
            {t.answer !== undefined && review?.tab !== t.id && (
              <div
                className="response row answer-bar"
                role="status"
                data-testid="answer"
              >
                <div className="answer-body">
                  <Answer text={t.answer} />
                  {t.clarification && (
                    <div className="reply-options">
                      {t.clarification.options.map((option) => (
                        <button
                          type="button"
                          key={option}
                          onClick={() => command(option)}
                        >
                          {option}
                        </button>
                      ))}
                    </div>
                  )}
                  {t.retryText && (
                    <div className="reply-options">
                      {p.model === "Local" &&
                      process.env.NEXT_PUBLIC_OMNI_AUTO === "yes" ? (
                        <button
                          type="button"
                          onClick={() => {
                            switchModel("Auto cloud");
                            command(t.draft.trim() || t.retryText!);
                          }}
                        >
                          Continue with Auto cloud
                        </button>
                      ) : (
                        p.model !== "Local" && (
                          <button
                            type="button"
                            onClick={() =>
                              command(t.draft.trim() || t.retryText!)
                            }
                          >
                            Retry
                          </button>
                        )
                      )}
                      <button
                        type="button"
                        onClick={(event) => void discover(event.currentTarget)}
                      >
                        Choose model
                      </button>
                    </div>
                  )}
                </div>
                <div className="row answer-actions">
                  {!t.clarification && !t.retryText && (
                    <Btn
                      name="Pin answer"
                      side="top"
                      onClick={() => command("pin")}
                    >
                      <Pin aria-hidden="true" />
                    </Btn>
                  )}
                  <Btn
                    name="Dismiss"
                    side="top"
                    onClick={() => edit({ answer: undefined }, false)}
                  >
                    <X aria-hidden="true" />
                  </Btn>
                </div>
              </div>
            )}
            {blank || streaming ? (
              <InfinityMark phase={runTab === t.id ? phase : "idle"} />
            ) : (
              t.answer === undefined && (
                <button
                  type="button"
                  className="chat-toggle"
                  aria-label={folded ? "Open prompt" : "Minimize prompt"}
                  title={folded ? "Open prompt (Ctrl+K)" : "Minimize prompt"}
                  aria-expanded={!folded}
                  aria-controls="canvas-composer"
                  onClick={() => {
                    setMinimized(!folded);
                    if (folded)
                      requestAnimationFrame(() => bar.current?.focus());
                  }}
                >
                  {folded ? (
                    <MessageCircle aria-hidden="true" />
                  ) : (
                    <ChevronDown aria-hidden="true" />
                  )}
                </button>
              )
            )}
            <div className="composer" id="canvas-composer" inert={folded}>
              <input
                ref={file}
                type="file"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f && f.size < 2000000) {
                    try {
                      const body = await f.text();
                      if (f.name.toLowerCase().endsWith(".csv"))
                        add(
                          "table",
                          {
                            board: parseCSV(
                              body,
                              f.name,
                              /stock|inventory/i.test(body.split("\n")[0])
                                ? "inventory"
                                : "table",
                            ),
                          },
                          undefined,
                          f.name,
                        );
                      else if (/\.json$/i.test(f.name)) {
                        try {
                          const data = jsonForm(body);
                          readProgram(data.code);
                          add("generated", data, undefined, f.name);
                        } catch {
                          add("note", { body }, undefined, f.name);
                          notify(
                            "Opened as text. JSON editing needs 1 to 40 supported fields.",
                          );
                          e.target.value = "";
                          return;
                        }
                      } else add("note", { body }, undefined, f.name);
                      notify("Imported " + f.name);
                    } catch {
                      answer("Unable to read this file. Check its format.");
                    }
                  } else answer("Choose a text file under 2 MB.");
                  e.target.value = "";
                }}
                accept=".md,.txt,.json,.csv"
              />
              <PromptBar
                editorRef={bar}
                value={t.draft}
                onValueChange={(draft) => edit({ draft }, false)}
                placeholder={
                  t.clarification
                    ? "Type your answer…"
                    : s
                      ? "Ask about or change " + s.title + "…"
                      : "Ask a question or describe what you need…"
                }
                background={colors.surface}
                color={colors.ink}
                menuBackground={colors.surface}
                sparkColor={light ? "#2145F5" : "#3156ED"}
                sparkBoost={0.6}
                glowMode="always"
                width={900}
                radius={28}
                squash={0.3}
                className="omni-prompt"
                busy={streaming}
                onSend={command}
                onStop={() => command("cancel")}
                onAttach={() => file.current?.click()}
                sources={[
                  {
                    key: "file",
                    name: "Attach file",
                    description: "CSV, text, JSON or Markdown",
                    attach: true,
                    icon: <Paperclip aria-hidden="true" />,
                  },
                  ...(!t.clarification && !t.draft.trim()
                    ? [
                        {
                          key: "browse",
                          name: "Page reader",
                          description: "Browse public pages and follow links",
                          icon: <Globe aria-hidden />,
                        },
                        {
                          key: "transcribe",
                          name: "Transcribe media",
                          description: "Audio and video on this device",
                          icon: <Headphones aria-hidden />,
                        },
                      ]
                    : []),
                  ...(!t.clarification && !t.draft.trim()
                    ? Object.entries(publicSources).map(([key, name]) => ({
                        key: "lookup:" + key,
                        name,
                        description: (
                          {
                            links: "Find articles",
                            weather: "Check local weather",
                            videos: "Find and play videos",
                            youtube: "Play a link or search on YouTube",
                            rates: "Look up exchange rates",
                            papers: "Find research papers",
                            github: "Search repositories",
                          } as Record<string, string>
                        )[key],
                        icon: <Search aria-hidden="true" />,
                      }))
                    : []),
                  ...t.items.map((i) => {
                    return {
                      key: i.id,
                      name: i.title,
                      description:
                        "Select on canvas · " +
                        (limits[i.kind]?.[0] ?? "Unsupported tool"),
                      icon: <ItemGlyph item={i} />,
                    };
                  }),
                ]}
                onPick={(key, rest) => {
                  if (key === "browse" || key === "transcribe") {
                    command("/" + key);
                    return;
                  }
                  if (key.startsWith("lookup:")) {
                    command("/" + key.slice(7));
                    return;
                  }
                  const target = t.items.find((i) => i.id === key);
                  if (target) {
                    const { w, h } = viewport();
                    setFocus("");
                    edit(
                      {
                        selected: [target.id],
                        draft: rest,
                        x: w / 2 - (target.x + target.w / 2) * t.z,
                        y: h / 2 - (target.y + target.h / 2) * t.z,
                      },
                      false,
                    );
                  }
                }}
                toolbar={
                  <>
                    {bitsEnabled ? (
                      <WarmTooltip
                        content="Choose a model"
                        side="top"
                        surfaceColor="var(--surface)"
                        inkColor="var(--ink)"
                      >
                        <button
                          type="button"
                          className="ghost model-picker"
                          aria-label={p.model}
                          aria-haspopup="dialog"
                          aria-expanded={menu === "model"}
                          aria-controls={
                            menu === "model" ? "model-menu" : undefined
                          }
                          onClick={(event) =>
                            void discover(event.currentTarget)
                          }
                          onKeyDown={(event) => {
                            if (
                              event.key === "ArrowDown" ||
                              event.key === "ArrowUp"
                            ) {
                              event.preventDefault();
                              void discover(event.currentTarget);
                            }
                          }}
                        >
                          {streaming ? (
                            <span aria-hidden="true" className="inline-flex">
                              <SignalOrb
                                state="thinking"
                                color={colors.action}
                                highlight={colors.spark}
                                size={20}
                              />
                            </span>
                          ) : (
                            <ProviderIcon name={p.model} />
                          )}
                          <span>{p.model}</span>
                          <ChevronDown aria-hidden="true" />
                        </button>
                      </WarmTooltip>
                    ) : (
                      <button
                        type="button"
                        className="ghost model-picker"
                        title="Choose a model"
                        aria-label={p.model}
                        aria-haspopup="dialog"
                        aria-expanded={menu === "model"}
                        aria-controls={
                          menu === "model" ? "model-menu" : undefined
                        }
                        onClick={(event) => void discover(event.currentTarget)}
                        onKeyDown={(event) => {
                          if (
                            event.key === "ArrowDown" ||
                            event.key === "ArrowUp"
                          ) {
                            event.preventDefault();
                            void discover(event.currentTarget);
                          }
                        }}
                      >
                        <ProviderIcon name={p.model} />
                        <span>{p.model}</span>
                        <ChevronDown aria-hidden="true" />
                      </button>
                    )}
                    {s && (
                      <button
                        className="scope"
                        type="button"
                        aria-label={"Clear scope · " + s.title}
                        onClick={() => edit({ selected: [] }, false)}
                      >
                        <span>{s.title}</span>
                        <X size={14} aria-hidden="true" />
                      </button>
                    )}
                  </>
                }
              />
            </div>
            {t.draft.length >= 1000 &&
              (bitsEnabled ? (
                <ContextMeter
                  limit={4000}
                  items={[
                    {
                      label: "Prompt",
                      tokens: t.draft.length,
                      color: colors.link,
                    },
                  ]}
                  title="Command length"
                  surfaceColor="var(--surface)"
                  color="var(--ink)"
                />
              ) : (
                <small className="status-chip" data-tone="muted">
                  {t.draft.length} / 4000 characters
                </small>
              ))}
            {toast &&
              (bitsEnabled ? (
                <SwipeToast
                  inline
                  className="air-toast"
                  key={toast}
                  title={toast}
                  onClose={() => notify("")}
                  icon={<Check aria-hidden="true" />}
                  background="var(--surface)"
                  color="var(--ink)"
                  fuseColor="var(--accent)"
                  closeButton
                />
              ) : (
                <div className="response row" role="status">
                  <Check aria-hidden="true" />
                  <span>{toast}</span>
                  <Btn name="Dismiss" side="top" onClick={() => notify("")}>
                    <X aria-hidden="true" />
                  </Btn>
                </div>
              ))}
            {blank && !streaming && (
              <div className="quick-actions">
                {p.model === "Auto cloud" && t.answer === undefined && (
                  <small className="model-notice">
                    AI uses your prompt and selected layout
                  </small>
                )}
                {t.calc && t.answer === String(t.calc.value) && (
                  <button
                    type="button"
                    className="ghost"
                    onClick={() =>
                      add("calculator", { expression: t.calc?.expression })
                    }
                  >
                    <Calculator aria-hidden="true" /> Edit numbers
                  </button>
                )}
              </div>
            )}
          </div>
          {mode === "Present" && (
            <nav className="exit slide-nav" aria-label="Presentation controls">
              {t.items.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous tool"
                    onClick={() => stepSlide(-1)}
                  >
                    ←
                  </button>
                  <span aria-live="polite">
                    {t.items.findIndex((i) => i.id === highlight) + 1} /{" "}
                    {t.items.length}
                  </span>
                  <button
                    type="button"
                    aria-label="Next tool"
                    onClick={() => stepSlide(1)}
                  >
                    →
                  </button>
                </>
              )}
              <button
                type="button"
                aria-label="Presentation help"
                onClick={() => showMenu("help")}
              >
                ?
              </button>
              <button type="button" onClick={() => setMode("Work")}>
                Exit presentation
              </button>
            </nav>
          )}
          {fault && (
            <div className="fault fault-banner" role="alert">
              <span className="fault-text">{fault}</span>
              <div className="row fault-actions">
                {bitsEnabled ? (
                  <SpecularButton
                    type="button"
                    size="sm"
                    radius={9}
                    tint={accentHex}
                    tintOpacity={light ? 0.14 : 0.18}
                    textColor={inkHex}
                    lineColor={accentHex}
                    baseColor={baseHex}
                    onClick={() => download("omni.json", projectExport(p))}
                  >
                    <Download aria-hidden="true" />
                    Download backup
                  </SpecularButton>
                ) : (
                  <Button
                    type="button"
                    variant="default"
                    size="sm"
                    onClick={() => download("omni.json", projectExport(p))}
                  >
                    <Download aria-hidden="true" />
                    Download backup
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
        {menu && (
          <>
            <div
              aria-hidden="true"
              className="scrim"
              onClick={() => showMenu(null, true)}
            />
            <section
              id={menu === "model" ? "model-menu" : undefined}
              ref={drawerRef}
              className="drawer float"
              data-theme={menu === "item" ? s?.theme || p.theme : p.theme}
              data-panel={menu}
              role="dialog"
              aria-modal="true"
              aria-labelledby="omni-drawer-title"
              onKeyDown={trapDrawerTab}
            >
              <div className="row between drawer-header">
                <div className="row">
                  <AirIcon name={panelIcons[menu]} />
                  <h2 id="omni-drawer-title">
                    {
                      {
                        item: "Tool options",
                        tabs: "Workspace",
                        model: "Choose a model",
                        objects: "Objects",
                        artifacts: "Files",
                        activity: "Activity",
                        help: "Canvas guide",
                        settings: "Settings",
                        share: "Share",
                      }[menu]
                    }
                  </h2>
                  {menu === "objects" && (
                    <span className="drawer-count badge-count">
                      {bitsEnabled ? (
                        <Counter
                          value={t.items.length}
                          fontSize={14}
                          fontWeight={600}
                          textColor="var(--accent)"
                          intro={false}
                        />
                      ) : (
                        t.items.length
                      )}
                    </span>
                  )}
                  {menu === "activity" && p.activity.length > 0 && (
                    <span className="drawer-count badge-count">
                      {p.activity.length}
                    </span>
                  )}
                  {menu === "tabs" && (
                    <span className="drawer-count badge-count">
                      {p.tabs.length}
                    </span>
                  )}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  data-drawer-close=""
                  aria-label="Close menu"
                  title="Close menu"
                  onClick={() => showMenu(null, true)}
                >
                  <X aria-hidden="true" />
                </Button>
              </div>
              <div className="drawer-body">
                {menu === "tabs" && (
                  <>
                    <div className="drawer-section doc">
                      <label>
                        Workspace name
                        <input
                          value={p.name}
                          onChange={(e) =>
                            commit({ ...live.current!, name: e.target.value })
                          }
                        />
                      </label>
                      <label>
                        Tab name
                        <input
                          value={t.title}
                          onChange={(e) => edit({ title: e.target.value })}
                        />
                      </label>
                    </div>
                    <div className="drawer-group">
                      <div className="drawer-group-title drawer-group-label">
                        Open tabs
                      </div>
                      {p.tabs.map((tabItem) => (
                        <button
                          type="button"
                          key={tabItem.id}
                          className="entry"
                          aria-pressed={tabItem.id === p.active}
                          onClick={() => switchTab(tabItem.id)}
                        >
                          <PanelTop aria-hidden="true" />
                          <span className="tool-meta">
                            <strong>{tabItem.title}</strong>
                            <small>{tabItem.items.length} tools</small>
                          </span>
                          {tabItem.id === p.active && (
                            <Check aria-hidden="true" />
                          )}
                        </button>
                      ))}
                    </div>
                    <div className="drawer-section doc">
                      <Button
                        type="button"
                        variant="subtle"
                        onClick={() => newTab(true)}
                      >
                        <Copy aria-hidden="true" />
                        Duplicate tab
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        disabled={
                          p.tabs.length < 2 || (running && runTab === t.id)
                        }
                        onClick={() => closeTab(t.id)}
                      >
                        Close tab
                      </Button>
                      {p.closed && (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            commit({
                              ...p,
                              tabs: [...p.tabs, p.closed!],
                              active: p.closed!.id,
                              closed: undefined,
                            });
                            showMenu(null);
                          }}
                        >
                          Reopen closed tab
                        </Button>
                      )}
                    </div>
                  </>
                )}
                {menu === "objects" && (
                  <>
                    {!t.items.length ? (
                      <div className="drawer-empty empty-card">
                        <Layers aria-hidden="true" />
                        <p>Describe what you want to create in the prompt.</p>
                      </div>
                    ) : (
                      <>
                        {t.items.length > 4 && (
                          <input
                            type="search"
                            className="drawer-search"
                            aria-label="Filter objects"
                            placeholder="Filter objects…"
                            value={objectFilter}
                            onChange={(e) => setObjectFilter(e.target.value)}
                          />
                        )}
                        {filteredObjects.map((i) => {
                          const isChosen = t.selected.includes(i.id);
                          return (
                            <div
                              className="object-row"
                              key={i.id}
                              data-selected={isChosen ? "" : undefined}
                            >
                              <button
                                type="button"
                                className="object-main"
                                aria-pressed={isChosen}
                                onClick={() => {
                                  edit({ selected: [i.id] }, false);
                                  showMenu(null);
                                  setFocus(i.id);
                                }}
                              >
                                <ItemGlyph item={i} />
                                <span className="tool-meta">
                                  <strong>{i.title}</strong>
                                  <small>
                                    {limits[i.kind]?.[0] ?? "Unsupported tool"}
                                  </small>
                                </span>
                                {i.locked && <Lock aria-hidden="true" />}
                              </button>
                              <div className="object-actions row">
                                <Btn
                                  name={"Options for " + i.title}
                                  side="left"
                                  onClick={() => {
                                    edit({ selected: [i.id] }, false);
                                    showMenu("item");
                                  }}
                                >
                                  <Ellipsis aria-hidden="true" />
                                </Btn>
                                <Btn
                                  name={"Remove " + i.title}
                                  side="left"
                                  onClick={() => {
                                    edit({
                                      items: t.items.filter(
                                        (x) =>
                                          x.id !== i.id && x.source !== i.id,
                                      ),
                                      selected: t.selected.filter(
                                        (x) => x !== i.id,
                                      ),
                                    });
                                    notify("Removed " + i.title);
                                  }}
                                >
                                  <Trash2 aria-hidden="true" />
                                </Btn>
                              </div>
                            </div>
                          );
                        })}
                        {!filteredObjects.length && (
                          <div className="drawer-empty empty-card">
                            <p>No objects match “{objectFilter}”.</p>
                          </div>
                        )}
                        {t.selected.length > 1 && (
                          <Button
                            type="button"
                            variant="default"
                            onClick={() => {
                              const group = uid();
                              edit({
                                items: t.items.map((i) =>
                                  t.selected.includes(i.id)
                                    ? { ...i, group }
                                    : i,
                                ),
                              });
                              notify(
                                "Grouped " + t.selected.length + " objects",
                              );
                            }}
                          >
                            Group selection
                          </Button>
                        )}
                      </>
                    )}
                  </>
                )}
                {menu === "item" && s && (
                  <>
                    <div className="drawer-section doc">
                      <label>
                        Title
                        <input
                          value={s.title}
                          onChange={(e) =>
                            patchItem(s.id, { title: e.target.value })
                          }
                        />
                      </label>
                      <div className="row wrap">
                        <span className="status-chip" data-tone="accent">
                          {limits[s.kind]?.[0] ?? "Unsupported tool"}
                        </span>
                        <span className="status-chip" data-tone="muted">
                          rev {s.rev}
                        </span>
                        <span className="status-chip" data-tone="muted">
                          {s.source
                            ? "Linked to " +
                              t.items.find((i) => i.id === s.source)?.title
                            : "Local object"}
                        </span>
                      </div>
                    </div>
                    <div className="drawer-section doc">
                      <div className="drawer-group-title drawer-group-label">
                        Geometry
                      </div>
                      <div className="geometry-grid">
                        {(["x", "y", "w", "h"] as const).map((key) => (
                          <label key={key}>
                            {key.toUpperCase()}
                            <input
                              type="number"
                              value={Math.round(s[key])}
                              onChange={(e) =>
                                patchItem(s.id, {
                                  [key]: Math.max(
                                    key === "w"
                                      ? 280
                                      : key === "h"
                                        ? 170
                                        : -100000,
                                    Number(e.target.value),
                                  ),
                                })
                              }
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                    <div className="drawer-section doc">
                      <Button
                        type="button"
                        variant="subtle"
                        onClick={() => copyItem(s)}
                      >
                        <Copy aria-hidden="true" />
                        Duplicate
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => patchItem(s.id, { locked: !s.locked })}
                      >
                        {s.locked ? (
                          <Unlock aria-hidden="true" />
                        ) : (
                          <Lock aria-hidden="true" />
                        )}
                        {s.locked ? "Unlock" : "Lock position"}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() =>
                          patchItem(s.id, {
                            theme:
                              (s.theme || p.theme) === "dark"
                                ? "light"
                                : "dark",
                          })
                        }
                      >
                        {(s.theme || p.theme) === "dark" ? (
                          <Sun aria-hidden="true" />
                        ) : (
                          <Moon aria-hidden="true" />
                        )}
                        Change appearance
                      </Button>
                      {!confirmRemoveItem ? (
                        <Button
                          type="button"
                          variant="danger"
                          onClick={() => setConfirmRemoveItem(true)}
                        >
                          <Trash2 aria-hidden="true" />
                          Remove from canvas
                        </Button>
                      ) : (
                        <div
                          className="inline-confirm"
                          role="group"
                          aria-label="Confirm removing tool"
                        >
                          <small>
                            Remove “{s.title}” and linked views from this tab?
                          </small>
                          <div className="row wrap confirm-row">
                            <Button
                              type="button"
                              variant="danger"
                              size="sm"
                              onClick={closeItem}
                            >
                              Confirm remove
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setConfirmRemoveItem(false)}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}
                {menu === "help" && (
                  <div className="canvas-guide">
                    <h3>Work</h3>
                    <p>
                      Drag a title to move a tool. Pull the lower-right corner
                      to resize it. Hold Space and drag to pan. Double-click a
                      title to focus. Press Escape to return.
                    </p>
                    <p>
                      Collapse the prompt with the chevron for extra room. Ctrl
                      + K brings it back. Use Fit to bring tools back into view.
                    </p>
                    <h3>Wiring</h3>
                    <p>
                      Use Link chart on a board to connect a chart. Change a
                      source row to update it. Wiring shows existing
                      connections. Select From or To to jump between linked
                      tools.
                    </p>
                    <h3>Present</h3>
                    <p>
                      Select a tool and choose Present. Move between tools with
                      the arrows. Inputs stay live and edits are saved. Escape
                      exits.
                    </p>
                    <h3>Search and refine</h3>
                    <p>
                      Use Auto cloud for public searches. Select a board and ask
                      to add or rename a column. A new tracker starts empty
                      unless you supply records or run a lookup.
                    </p>
                    <button type="button" onClick={() => showMenu("activity")}>
                      Review activity
                    </button>
                    <h3>Feedback</h3>
                    <p>
                      Describe what you tried and what happened. GitHub issues
                      are public. Leave out private data and keys.
                    </p>
                    <a
                      href="https://github.com/Sury2797/Omni-Canvas/issues/new"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Report an issue on GitHub ↗
                    </a>
                  </div>
                )}
                {menu === "settings" && (
                  <div className="settings-list">
                    <h3>Appearance</h3>
                    <div className="preference-row">
                      <FieldCaption label="Theme" />
                      <div
                        className="theme-options"
                        role="group"
                        aria-label="Theme"
                      >
                        {(["light", "dark"] as const).map((theme) => (
                          <button
                            key={theme}
                            type="button"
                            aria-pressed={p.theme === theme}
                            onClick={() => {
                              if (p.theme !== theme)
                                commit({ ...live.current!, theme });
                            }}
                          >
                            {theme === "light" ? (
                              <Sun aria-hidden="true" />
                            ) : (
                              <Moon aria-hidden="true" />
                            )}
                            {theme === "light" ? "Light" : "Dark"}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="preference-row">
                      <span className="field-caption">
                        <AirIcon name="rows-3" />
                        Compact layout
                      </span>
                      {bitsEnabled ? (
                        <SquishSwitch
                          checked={p.compact}
                          onChange={(next) =>
                            commit({ ...live.current!, compact: next })
                          }
                          label=""
                          ariaLabel="Compact layout"
                          width={44}
                          height={24}
                          radius={12}
                          trackColor={colors.controlEdge}
                          trackOnColor={accentHex}
                          thumbColor={colors.ink}
                          thumbOnColor={colors.onAction}
                        />
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          aria-label="Compact layout"
                          aria-pressed={p.compact}
                          onClick={() =>
                            commit({ ...live.current!, compact: !p.compact })
                          }
                        >
                          {p.compact ? "On" : "Off"}
                        </Button>
                      )}
                    </div>
                    <ProviderSettings
                      current={personal}
                      onChange={(next) => {
                        setPersonal(next);
                        switchModel(next ? personalName(next) : "Local");
                      }}
                    />
                    <h3>Workspace</h3>
                    <label className="memory-field">
                      <span className="field-caption">
                        <AirIcon name="user" />
                        Project memory
                      </span>
                      <textarea
                        rows={2}
                        value={p.memory}
                        placeholder="Preferences for this workspace"
                        onChange={(e) =>
                          commit({ ...live.current!, memory: e.target.value })
                        }
                      />
                    </label>
                    <div className="settings-backups">
                      <button
                        type="button"
                        className="settings-action"
                        aria-describedby="export-note"
                        onClick={() => download("omni.json", projectExport(p))}
                      >
                        <AirIcon name="download" />
                        Download workspace
                      </button>
                      <small id="export-note">
                        Includes private drafts and data. Excludes access links
                        and media files.
                      </small>
                      {hosted && (
                        <button
                          className="settings-action"
                          onClick={async () => {
                            const { error } = await (
                              await import("../lib/host")
                            )
                              .db()
                              .storage.from("omni-private")
                              .upload(
                                "backup-" + crypto.randomUUID() + ".json",
                                new Blob([projectExport(p)], {
                                  type: "application/json",
                                }),
                              );
                            setSave(
                              error ? "Backup failed" : "Cloud backup saved",
                            );
                          }}
                        >
                          <AirIcon name="cloud-upload" />
                          Back up workspace to private storage
                        </button>
                      )}
                      {guest.active && (
                        <button
                          className="settings-action"
                          disabled={save === "Saving…"}
                          onClick={async () => {
                            if (guest.signedIn) {
                              const { db } = await import("../lib/host");
                              const { error } = await db().auth.signOut({
                                scope: "local",
                              });
                              if (error)
                                return notify(
                                  "Unable to sign out. Please retry.",
                                );
                            }
                            try {
                              sessionStorage.removeItem("omni.free.tab");
                            } catch {}
                            location.reload();
                          }}
                        >
                          <AirIcon name="log-out" />
                          {guest.signedIn ? "Sign out" : "Leave free workspace"}
                        </button>
                      )}
                      {hosted && (
                        <button
                          className="settings-action"
                          onClick={async () => {
                            await (
                              await import("../lib/host")
                            )
                              .db()
                              .auth.signOut();
                            location.reload();
                          }}
                        >
                          <AirIcon name="log-out" />
                          Sign out
                        </button>
                      )}
                      <Recovery
                        project={p}
                        restore={(saved) => {
                          pending.current?.abort();
                          setFocus("");
                          showMenu(null);
                          commit(
                            restoreViews(
                              live.current!,
                              hydrateLegacyForms(saved),
                            ),
                            true,
                            "Restored layout and tools from revision " +
                              saved.rev,
                          );
                        }}
                      />
                    </div>
                    <details className="settings-keys">
                      <summary>
                        <AirIcon name="keyboard" />
                        Keyboard shortcuts
                        <ChevronRight aria-hidden="true" />
                      </summary>
                      <div className="shortcut-grid">
                        <span>Focus command</span>
                        <kbd className="shortcut-key">Ctrl K</kbd>
                        <span>Undo edit</span>
                        <kbd className="shortcut-key">Ctrl Z</kbd>
                        <span>Fit canvas</span>
                        <kbd className="shortcut-key">0</kbd>
                        <span>Close / return</span>
                        <kbd className="shortcut-key">Esc</kbd>
                        <span>Remove selected</span>
                        <kbd className="shortcut-key">Del</kbd>
                        <span>Pan canvas</span>
                        <kbd className="shortcut-key">Space</kbd>
                      </div>
                      <small>Shift-click tool titles to select several.</small>
                    </details>
                    <small className="settings-storage" data-tone={saveTone}>
                      <AirIcon name={hosted ? "cloud-upload" : "lock"} />
                      {save}
                    </small>
                  </div>
                )}
                {menu === "artifacts" && <Artifacts theme={p.theme} />}
                {menu === "activity" && (
                  <>
                    {!p.activity.length ? (
                      <div className="drawer-empty empty-card">
                        <Activity aria-hidden="true" />
                        <p>No activity yet.</p>
                      </div>
                    ) : (
                      p.activity.map((event, i) => {
                        const split = event.indexOf(" · ");
                        const stamp = split > 0 ? event.slice(0, split) : "";
                        const msg = split > 0 ? event.slice(split + 3) : event;
                        return (
                          <div className="activity-row" key={i}>
                            {stamp && (
                              <span className="activity-time">{stamp}</span>
                            )}
                            <p>{msg}</p>
                          </div>
                        );
                      })
                    )}
                  </>
                )}
                {menu === "model" && (
                  <>
                    <div className="drawer-group">
                      <button
                        type="button"
                        className="entry model-option"
                        aria-label="Local · on device"
                        aria-describedby="local-model-info"
                        aria-pressed={p.model === "Local"}
                        onClick={() => switchModel("Local")}
                      >
                        <ProviderIcon name="Local" />
                        <span className="tool-meta">
                          <strong>Local · on device</strong>
                          <small id="local-model-info">
                            Calculations, filters and local tools
                          </small>
                        </span>
                        {p.model === "Local" && (
                          <span className="model-check">
                            <Check aria-hidden="true" />
                          </span>
                        )}
                      </button>
                      {(personal
                        ? [personalName(personal), ...models]
                        : models
                      ).map((m, index) => (
                        <button
                          type="button"
                          className="entry model-option"
                          key={m}
                          aria-label={m}
                          aria-describedby={"server-model-" + index}
                          aria-pressed={p.model === m}
                          onClick={() => switchModel(m)}
                        >
                          <ProviderIcon name={m} />
                          <span className="tool-meta">
                            <strong>{m}</strong>
                            <small id={"server-model-" + index}>
                              {m === "Auto cloud"
                                ? "Free routes · " +
                                  cloud
                                    .filter((n) => n !== "Nebius")
                                    .join(" → ")
                                : personal && m === personalName(personal)
                                  ? "Your key · " + personal.model
                                  : cloud.includes(m)
                                    ? "Cloud · single provider"
                                    : "Local server model"}
                            </small>
                          </span>
                          {p.model === m && (
                            <span className="model-check">
                              <Check aria-hidden="true" />
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                    <div className="model-status" role="status">
                      {modelInfo === "Checking models…" && (
                        <StatusMark
                          status="running"
                          label={null}
                          size={16}
                          color="var(--accent)"
                          strike={false}
                        />
                      )}
                      <p>{modelInfo}</p>
                      {modelError && (
                        <button type="button" onClick={() => void discover()}>
                          Retry
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            </section>
          </>
        )}
      </main>
    </AirScope>
  );
  return bitsEnabled ? (
    <WarmTooltipGroup delay={320} warmWindow={260}>
      {workspaceNode}
    </WarmTooltipGroup>
  ) : (
    workspaceNode
  );
}
