"use client";
import React, {
  Component,
  createContext,
  useContext,
  useSyncExternalStore,
  type ComponentProps,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Renderer as OpenUI } from "@openuidev/react-lang";
import { air, type Theme } from "../lib/air";

const Scope = createContext<string | undefined>(undefined);
const prefersDark = () => matchMedia("(prefers-color-scheme:dark)");
function subscribe(sync: () => void) {
  const query = prefersDark();
  query.addEventListener("change", sync);
  return () => query.removeEventListener("change", sync);
}
const system = (): Theme => (prefersDark().matches ? "dark" : "light");
const server = (): Theme => "light";
export function AirScope({
  theme,
  children,
}: {
  theme?: string;
  children: ReactNode;
}) {
  return <Scope.Provider value={theme}>{children}</Scope.Provider>;
}
function useTheme(): Theme {
  const theme = useContext(Scope);
  const fallback = useSyncExternalStore<Theme>(subscribe, system, server);
  return theme === "light" || theme === "dark" ? theme : fallback;
}
export function useAir() {
  return air(useTheme());
}

function Portal({ children }: { children: ReactNode }) {
  return (
    <div
      style={{ display: "contents" }}
      data-theme={useTheme()}
      data-air-portal=""
    >
      {children}
    </div>
  );
}
export function scopedPortal(
  children: ReactNode,
  container: Element | DocumentFragment,
  key?: string | null,
) {
  return createPortal(<Portal>{children}</Portal>, container, key);
}
// The tooltip group is shared. Its active trigger can belong to any canvas object.
export function TooltipScope({
  trigger,
  children,
}: {
  trigger: HTMLElement;
  children: ReactNode;
}) {
  const root = trigger.closest<HTMLElement>("[data-theme]");
  const theme = useSyncExternalStore(
    (sync) => {
      const observer = new MutationObserver(sync);
      if (root)
        observer.observe(root, {
          attributes: true,
          attributeFilter: ["data-theme"],
        });
      return () => observer.disconnect();
    },
    () => root?.dataset.theme,
    () => undefined,
  );
  return (
    <div data-theme={theme} style={{ display: "contents" }} data-air-portal="">
      {children}
    </div>
  );
}

class Recovery extends Component<{ children: ReactNode; response: string }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidUpdate(previous: Readonly<{ response: string }>) {
    if (this.state.failed && previous.response !== this.props.response)
      this.setState({ failed: false });
  }
  render() {
    return this.state.failed ? (
      <span role="alert">
        This view could not be displayed.{" "}
        <button type="button" onClick={() => this.setState({ failed: false })}>
          Retry view
        </button>
      </span>
    ) : (
      this.props.children
    );
  }
}
export function Renderer(props: ComponentProps<typeof OpenUI>) {
  return (
    <div
      className="air-node"
      data-air-renderer=""
      data-streaming={props.isStreaming || undefined}
    >
      <Recovery response={props.response ?? ""}>
        <OpenUI {...props} publishObservability={false} />
      </Recovery>
    </div>
  );
}
