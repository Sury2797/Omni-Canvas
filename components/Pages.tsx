"use client";
import { Globe, Link2, Square, Table2, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { makeBoard } from "../lib/board";
import { extract, retrieve } from "../lib/extract";
import { compareText } from "../lib/files";
import StatusMark from "./bits/StatusMark";
import type { Host } from "./Tools";

const BITS = process.env.NEXT_PUBLIC_OMNI_BITS !== "off";
type Snapshot = ReturnType<typeof extract>;

export default function Pages({ item, patch, add }: Host) {
  const d = item.data,
    urls = String(
      d.urls ??
        String(d.query || "")
          .match(/https:\/\/[^\s]+/g)
          ?.join("\n") ??
        "",
    );
  const [running, display] = useState(""),
    [progress, setProgress] = useState({ current: 0, total: 0 }),
    [status, tell] = useState(""),
    [hasError, flagError] = useState(false),
    controller = useRef<AbortController | null>(null);
  const snapshots = (d.snapshots || []) as Snapshot[];
  const urlCount = urls
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean).length;

  useEffect(() => () => controller.current?.abort(), []);

  const open = (rows: Record<string, string>[], title: string) => {
    if (!rows.length) {
      flagError(false);
      return tell("No matching rows found.");
    }
    add(
      "table",
      { board: makeBoard(rows, "HTML snapshots", "table") },
      item.id,
      title,
    );
  };

  async function read(input: (string | File)[]) {
    if (!input.length || input.length > 20) {
      flagError(true);
      return tell("Choose 1 to 20 pages.");
    }
    const ctrl = (controller.current = new AbortController());
    const failures: string[] = [],
      next = snapshots.slice();
    tell("");
    flagError(false);
    setProgress({ current: 0, total: input.length });
    for (const [i, entry] of input.entries()) {
      if (ctrl.signal.aborted) break;
      const label = typeof entry === "string" ? entry : entry.name;
      setProgress({ current: i, total: input.length });
      display(i + 1 + " of " + input.length + " · " + label);
      try {
        if (typeof entry !== "string" && entry.size > 1000000)
          throw Error("Choose a smaller file.");
        const result =
          typeof entry === "string"
            ? await retrieve(entry, ctrl.signal)
            : extract(await entry.text(), entry.name);
        if (ctrl.signal.aborted) break;
        if (JSON.stringify([...next, result]).length > 3500000)
          throw Error("Snapshot budget reached. Start another page reader.");
        next.push(result);
        patch({ snapshots: [...next] });
      } catch (e) {
        failures.push(
          label +
            " · " +
            (e instanceof TypeError
              ? "The browser could not read this page. It may block cross-site access or redirect. Save the page as HTML and use Import HTML."
              : e instanceof Error && e.name === "TimeoutError"
                ? "Timed out. Retry or import a saved copy."
                : (e as Error).message),
        );
      }
    }
    setProgress({ current: 0, total: 0 });
    display("");
    flagError(failures.length > 0);
    tell(
      (ctrl.signal.aborted ? "Stopped. " : "") +
        (next.length - snapshots.length) +
        " new snapshots. " +
        failures.join(" · "),
    );
  }

  const ratio =
    progress.total > 0 ? (progress.current + 0.5) / progress.total : undefined;

  return (
    <div className="doc">
      <div
        style={{
          display: "grid",
          gap: 8,
          padding: 12,
          borderRadius: 12,
          border: "1px solid var(--line)",
          background: "color-mix(in srgb, var(--soft) 45%, var(--surface))",
        }}
      >
        <div className="row between" style={{ gap: 8 }}>
          <label htmlFor={`pages-urls-${item.id}`} style={{ fontWeight: 550 }}>
            Public HTTPS pages · one per line
          </label>
          <span
            className="status-chip"
            data-tone={urlCount > 20 ? "bad" : "muted"}
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {urlCount} / 20
          </span>
        </div>

        <textarea
          id={`pages-urls-${item.id}`}
          value={urls}
          disabled={!!running}
          placeholder="https://example.org/notes"
          style={{
            fontFamily: "var(--font-mono, 'Geist Mono Variable', monospace)",
            fontSize: 12.5,
            minHeight: 84,
          }}
          onChange={(e) => patch({ urls: e.target.value })}
        />

        <small style={{ color: "var(--muted)", margin: 0 }}>
          Scripts stay off. Addresses load directly without cookies (up to 20, 1
          MB each). Pages needing sign-in require an exported HTML file.
        </small>

        <div className="row wrap" style={{ gap: 8 }}>
          {running ? (
            <button
              type="button"
              className="outline-button"
              onClick={() => controller.current?.abort()}
            >
              <Square size={12} aria-hidden />
              Stop reading
            </button>
          ) : (
            <>
              <button
                type="button"
                className="primary"
                disabled={!urls.trim()}
                onClick={() =>
                  read(
                    urls
                      .split("\n")
                      .map((s) => s.trim())
                      .filter(Boolean),
                  )
                }
              >
                <Globe size={14} aria-hidden />
                Read pages
              </button>
              <label
                className="outline-button"
                style={{
                  position: "relative",
                  overflow: "hidden",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Upload size={13} aria-hidden />
                Import HTML
                <input
                  type="file"
                  accept=".html,.htm"
                  multiple
                  style={{
                    position: "absolute",
                    inset: 0,
                    opacity: 0,
                    cursor: "pointer",
                  }}
                  onChange={(e) => {
                    void read(Array.from(e.target.files || []));
                    e.target.value = "";
                  }}
                />
              </label>
            </>
          )}
        </div>

        {running && (
          <div
            role="progressbar"
            aria-label="Reading pages"
            aria-valuemin={0}
            aria-valuemax={progress.total || 1}
            aria-valuenow={progress.current + 1}
            style={{
              height: 5,
              borderRadius: 999,
              background: "var(--surface)",
              border: "1px solid var(--line)",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                height: "100%",
                width: `${Math.min(100, Math.round((ratio || 0.1) * 100))}%`,
                background: "var(--accent)",
                transition: "width 220ms cubic-bezier(0.16, 1, 0.3, 1)",
              }}
            />
          </div>
        )}
      </div>

      {(running || status) && (
        <div
          role={hasError && !running ? "alert" : "status"}
          aria-live="polite"
          className="row"
          style={{
            gap: 8,
            alignItems: "center",
            padding: "8px 10px",
            borderRadius: 10,
            border:
              hasError && !running
                ? "1px solid color-mix(in srgb, var(--bad) 45%, var(--line))"
                : "1px solid var(--line)",
            background:
              hasError && !running ? "var(--bad-soft)" : "var(--soft)",
            fontSize: 12.5,
          }}
        >
          {BITS ? (
            <StatusMark
              status={running ? "running" : hasError ? "failed" : "done"}
              progress={running ? ratio : undefined}
              size={15}
              color="var(--accent)"
              doneColor="var(--ok)"
              errorColor="var(--bad)"
              strike={false}
            />
          ) : null}
          <span style={{ minWidth: 0 }}>{running || status}</span>
        </div>
      )}

      {!snapshots.length ? (
        <div
          className="empty-card"
          style={{
            border: "1px dashed var(--line)",
            borderRadius: 12,
            padding: "16px 14px",
            textAlign: "center",
            color: "var(--muted)",
            background: "color-mix(in srgb, var(--soft) 35%, transparent)",
          }}
        >
          <p style={{ margin: 0, fontSize: 13 }}>
            No snapshots yet. Read public HTTPS URLs or import saved HTML files
            to extract passages, links, and tables.
          </p>
        </div>
      ) : (
        <>
          <div className="row wrap between" style={{ gap: 6 }}>
            <small style={{ color: "var(--muted)", margin: 0 }}>
              {snapshots.length}{" "}
              {snapshots.length === 1 ? "snapshot" : "snapshots"} saved
            </small>
            <div className="row wrap" style={{ gap: 6 }}>
              <button
                type="button"
                onClick={() =>
                  open(
                    snapshots.map((s) => ({
                      Title: s.title,
                      Source: s.source,
                      Checked: s.checked,
                      Headings: s.sections.slice(0, 3).join(" / "),
                      Links: String(s.links.length),
                    })),
                    "Page comparison",
                  )
                }
              >
                Compare pages
              </button>
              {snapshots.length >= 2 && (
                <button
                  type="button"
                  onClick={() =>
                    open(
                      compareText(
                        snapshots.at(-2)!.sections.join("\n\n"),
                        snapshots.at(-1)!.sections.join("\n\n"),
                      ),
                      "Latest changes",
                    )
                  }
                >
                  Compare last two texts
                </button>
              )}
            </div>
          </div>

          <div style={{ display: "grid", gap: 8 }}>
            {snapshots.map((s, i) => (
              <details
                key={i}
                style={{
                  border: "1px solid var(--line)",
                  borderRadius: 12,
                  padding: "8px 12px",
                  background: "var(--surface)",
                }}
              >
                <summary
                  style={{
                    fontWeight: 550,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <span style={{ minWidth: 0 }}>
                    {s.title || s.source} · {s.sections.length} passages
                  </span>
                  <span className="row" style={{ gap: 4, flexWrap: "wrap" }}>
                    <span
                      style={{
                        fontSize: 11,
                        padding: "1px 7px",
                        borderRadius: 999,
                        background: "var(--soft)",
                        color: "var(--muted)",
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {s.links.length} links
                    </span>
                    <span
                      style={{
                        fontSize: 11,
                        padding: "1px 7px",
                        borderRadius: 999,
                        background: "var(--soft)",
                        color: "var(--muted)",
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {s.tables.length} tables
                    </span>
                  </span>
                </summary>
                <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
                  <small
                    style={{
                      color: "var(--muted)",
                      fontFamily:
                        "var(--font-mono, 'Geist Mono Variable', monospace)",
                      fontSize: 11.5,
                      margin: 0,
                    }}
                  >
                    {s.source} · {s.checked}
                  </small>
                  <div className="row wrap" style={{ gap: 6 }}>
                    <button
                      type="button"
                      disabled={!s.links.length}
                      onClick={() => open(s.links, "Links")}
                    >
                      <Link2 size={13} aria-hidden />
                      {s.links.length} HTTPS links
                    </button>
                    {s.tables.map((t, j) => (
                      <button
                        type="button"
                        key={j}
                        disabled={!t.length}
                        onClick={() => open(t, "Table " + (j + 1))}
                      >
                        <Table2 size={13} aria-hidden />
                        Table {j + 1} · {t.length || "unsupported"}
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={!s.sections.length}
                      onClick={() =>
                        add(
                          "note",
                          { body: s.source + "\n\n" + s.sections.join("\n\n") },
                          item.id,
                          s.title || "Extract",
                        )
                      }
                    >
                      Save text
                    </button>
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gap: 6,
                      maxHeight: 260,
                      overflow: "auto",
                      paddingTop: 6,
                      borderTop: "1px solid var(--line)",
                    }}
                  >
                    {s.sections.map((p, j) => (
                      <p key={j} style={{ margin: 0, fontSize: 13 }}>
                        {p}
                      </p>
                    ))}
                  </div>
                </div>
              </details>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
