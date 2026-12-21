"use client";
import { Globe, Link2, Square, Table2, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { makeBoard } from "../lib/board";
import { destination, extract, retrieve } from "../lib/extract";
import { readPublic } from "../lib/readPublic";
import { compareText } from "../lib/files";
import StatusMark from "./bits/StatusMark";
import type { Host } from "./Tools";

const BITS = process.env.NEXT_PUBLIC_OMNI_BITS !== "off";
function isPublic(value: string) {
  try {
    return !!destination(value);
  } catch {
    return false;
  }
}
type Snapshot = ReturnType<typeof extract>;

export default function Pages({ item, patch, add, compose }: Host) {
  const d = item.data,
    urls = String(
      d.urls ??
        String(d.query || "")
          .match(/https:\/\/[^\s]+/g)
          ?.join("\n") ??
        "",
    );
  const mode = d.reader ? "reader" : "direct";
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
    if (controller.current) return;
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
            ? mode === "reader"
              ? await readPublic(entry, ctrl.signal)
              : await retrieve(entry, ctrl.signal)
            : extract(await entry.text(), entry.name);
        if (ctrl.signal.aborted) break;
        if (JSON.stringify([...next, result]).length > 3500000)
          throw Error("Snapshot budget reached. Start another page reader.");
        next.push(result);
        patch({ snapshots: [...next] });
      } catch (e) {
        if (ctrl.signal.aborted) break;
        failures.push(
          label +
            " · " +
            (e instanceof TypeError
              ? "The browser could not read this page. It may block cross-site access or redirect. Try Public reader or import saved HTML."
              : e instanceof Error && e.name === "TimeoutError"
                ? "Timed out. Retry or import a saved copy."
                : (e as Error).message),
        );
      }
    }
    controller.current = null;
    setProgress({ current: 0, total: 0 });
    display("");
    flagError(failures.length > 0);
    tell((ctrl.signal.aborted ? "Stopped. " : "") + failures.join(" · "));
  }

  const ratio =
    progress.total > 0 ? (progress.current + 0.5) / progress.total : undefined;

  return (
    <div className="doc">
      <details open={!snapshots.length || !!running || hasError}>
        <summary
          style={{ fontWeight: 550, cursor: "pointer", marginBottom: 8 }}
        >
          Page addresses and connection
        </summary>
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
            <label
              htmlFor={`pages-urls-${item.id}`}
              style={{ fontWeight: 550 }}
            >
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
            <label>
              Connection{" "}
              <select
                aria-label="Page connection"
                disabled={!!running}
                value={mode}
                onChange={(e) => {
                  const reader = e.target.value === "reader";
                  patch({ reader });
                }}
              >
                <option value="direct">Direct from browser</option>
                <option value="reader">Public reader</option>
              </select>
            </label>
          </small>
          <small style={{ color: "var(--muted)", margin: 0 }}>
            {mode === "reader"
              ? "OmniCanvas receives public URLs and follows up to three redirects. Avoid private links."
              : "Direct mode may be blocked by the site."}{" "}
            No cookies or scripts. HTML up to 1 MB per page.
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
      </details>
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
            {snapshots
              .slice()
              .reverse()
              .map((s, i) => (
                <details
                  key={s.checked + (snapshots.length - i) + s.source}
                  open={i === 0}
                  style={{
                    overflowWrap: "anywhere",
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
                      {s.title || s.source} · {s.sections.length}{" "}
                      {s.sections.length === 1 ? "passage" : "passages"}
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
                        {s.links.length}{" "}
                        {s.links.length === 1 ? "link" : "links"}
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
                        {s.tables.length}{" "}
                        {s.tables.length === 1 ? "table" : "tables"}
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
                      {s.source} · {new Date(s.checked).toLocaleString()}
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
                      {compose && s.sections.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            flagError(false);
                            tell(
                              compose(
                                [
                                  s.title,
                                  s.source.slice(0, 180),
                                  s.sections.join(" ").slice(0, 640),
                                ].join("\n"),
                              ),
                            );
                          }}
                        >
                          Use in prompt
                        </button>
                      )}
                      {isPublic(s.source) && (
                        <button
                          type="button"
                          disabled={!!running}
                          onClick={() => read([s.source])}
                        >
                          Refresh page
                        </button>
                      )}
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
                            {
                              body: s.source + "\n\n" + s.sections.join("\n\n"),
                            },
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
                      {s.sections.length === 0 && (
                        <small>
                          No readable text found. This page may require scripts.
                        </small>
                      )}
                      {s.sections.map((p, j) => (
                        <p key={j} style={{ margin: 0, fontSize: 13 }}>
                          {p}
                        </p>
                      ))}
                    </div>
                  </div>
                  {Boolean(s.links.length) && (
                    <details>
                      <summary>Follow a link</summary>
                      <div
                        style={{
                          display: "grid",
                          gap: 8,
                          maxHeight: 224,
                          overflow: "auto",
                          paddingBlock: 8,
                        }}
                      >
                        {s.links
                          .filter((link) => isPublic(link.URL))
                          .map((link, j) => (
                            <button
                              key={j}
                              type="button"
                              disabled={!!running}
                              style={{
                                height: "auto",
                                textAlign: "start",
                                display: "block",
                                whiteSpace: "normal",
                                overflowWrap: "anywhere",
                              }}
                              onClick={() => read([link.URL])}
                            >
                              {link.Label || "Read page"}
                              <small
                                style={{
                                  display: "block",
                                  color: "var(--muted)",
                                }}
                              >
                                {link.URL}
                              </small>
                            </button>
                          ))}
                      </div>
                    </details>
                  )}
                </details>
              ))}
          </div>
        </>
      )}
    </div>
  );
}
