"use client";
import { Archive, FileSpreadsheet, FileText, Split } from "lucide-react";
import { useState } from "react";
import { makeBoard } from "../lib/board";
import {
  allowed,
  archive,
  combine,
  compareText,
  fingerprint,
  splitPDF,
} from "../lib/files";
import { download } from "../lib/workspace";
import StatusMark from "./bits/StatusMark";
import type { Host } from "./Tools";

const BITS = process.env.NEXT_PUBLIC_OMNI_BITS !== "off";
const LIMIT = 30_000_000;

type FileEntry = { file: File; hash: string; include: boolean };

export default function Files({ add, item }: Host) {
  const [files, set] = useState<FileEntry[]>([]),
    [message, tell] = useState(""),
    [hasError, flagError] = useState(false),
    [busy, lock] = useState(false);
  const [range, pages] = useState(""),
    [prefix, name] = useState("page"),
    [merge, preview] = useState<ReturnType<typeof combine>>();
  const selected = files.filter((f) => f.include).map((f) => f.file);
  const total = selected.reduce((n, f) => n + f.size, 0);
  const pdf = selected.length === 1 && /\.pdf$/i.test(selected[0].name);
  const sizePct = Math.min(100, (total / LIMIT) * 100);

  async function run(work: () => Promise<void>) {
    if (busy) return;
    lock(true);
    tell("");
    flagError(false);
    try {
      await work();
    } catch (e) {
      flagError(true);
      tell(
        e instanceof Error
          ? e.message.slice(0, 220)
          : "Unable to process selection.",
      );
    } finally {
      lock(false);
    }
  }

  function list(input: File[]) {
    set([]);
    preview(undefined);
    void run(async () => {
      if (input.length > 100 || input.reduce((n, f) => n + f.size, 0) > LIMIT)
        throw Error("Select up to 100 files totaling 30 MB.");
      const entries: FileEntry[] = [];
      for (const file of input)
        entries.push({
          file,
          include: false,
          hash: allowed(file.name)
            ? await fingerprint(await file.arrayBuffer())
            : "",
        });
      set(entries);
      tell(
        "Select the files to include. Review their contents for private information first.",
      );
    });
  }

  const eligibleCount = files.filter((f) => f.hash).length;

  return (
    <div className="doc">
      <div
        style={{
          border: "1px dashed var(--line)",
          borderRadius: 12,
          padding: 12,
          background: "color-mix(in srgb, var(--soft) 45%, var(--surface))",
          display: "grid",
          gap: 6,
        }}
      >
        <input
          type="file"
          multiple
          disabled={busy}
          aria-label="Select resources"
          onChange={(e) => {
            list(Array.from(e.target.files || []));
            e.target.value = "";
          }}
        />
        <small style={{ color: "var(--muted)", margin: 0 }}>
          Only selected files are read. Nothing is deleted. Reselect originals
          after reloading.
        </small>
      </div>

      {!files.length && !busy && (
        <div
          className="empty-card"
          style={{
            border: "1px solid var(--line)",
            borderRadius: 12,
            padding: "14px 16px",
            color: "var(--muted)",
            background: "color-mix(in srgb, var(--soft) 30%, transparent)",
          }}
        >
          <p style={{ margin: 0, fontSize: 13 }}>
            Choose local files to flag exact duplicates, pack a verified ZIP,
            merge CSV columns, compare text paragraphs, or split a PDF.
          </p>
        </div>
      )}

      {files.length > 0 && (
        <>
          <div className="row wrap between" style={{ gap: 8 }}>
            <small
              style={{
                color: "var(--muted)",
                margin: 0,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {files.length} {files.length === 1 ? "file" : "files"} ·{" "}
              {eligibleCount} eligible
            </small>
            <div className="row wrap" style={{ gap: 6 }}>
              <button
                type="button"
                disabled={busy || !eligibleCount}
                style={{ minHeight: 28, padding: "2px 8px", fontSize: 12 }}
                onClick={() => {
                  const seen = new Set<string>();
                  preview(undefined);
                  set(
                    files.map((f) => {
                      if (!f.hash || seen.has(f.hash))
                        return { ...f, include: false };
                      seen.add(f.hash);
                      return { ...f, include: true };
                    }),
                  );
                }}
              >
                Select unique
              </button>
              <button
                type="button"
                disabled={busy || !selected.length}
                style={{ minHeight: 28, padding: "2px 8px", fontSize: 12 }}
                onClick={() => {
                  preview(undefined);
                  set(files.map((f) => ({ ...f, include: false })));
                }}
              >
                Clear
              </button>
            </div>
          </div>

          <div style={{ display: "grid", gap: 6 }}>
            {files.map(({ file, hash, include }, i) => {
              const matches = hash
                ? files.flatMap((s, k) =>
                    s.hash === hash && k !== i ? [k + 1] : [],
                  )
                : [];
              return (
                <label
                  key={i}
                  className="row"
                  style={{
                    gap: 10,
                    padding: "8px 10px",
                    borderRadius: 10,
                    border: include
                      ? "1px solid color-mix(in srgb, var(--accent) 45%, var(--line))"
                      : "1px solid var(--line)",
                    background: include
                      ? "color-mix(in srgb, var(--accent) 8%, var(--surface))"
                      : !hash
                        ? "color-mix(in srgb, var(--soft) 45%, transparent)"
                        : "var(--surface)",
                    opacity: !hash ? 0.78 : 1,
                    cursor: !hash || busy ? "default" : "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    disabled={!hash || busy}
                    checked={include}
                    style={{ width: 16, height: 16, flexShrink: 0 }}
                    onChange={() => {
                      preview(undefined);
                      set(
                        files.map((f, k) =>
                          i === k ? { ...f, include: !include } : f,
                        ),
                      );
                    }}
                  />
                  <span
                    style={{
                      flex: 1,
                      minWidth: 0,
                      display: "grid",
                      gap: 3,
                    }}
                  >
                    <span
                      style={{
                        display: "flex",
                        alignItems: "baseline",
                        justifyContent: "space-between",
                        gap: 8,
                        flexWrap: "wrap",
                      }}
                    >
                      <span style={{ fontWeight: 520, minWidth: 0 }}>
                        {i + 1}. {file.name}
                      </span>
                      <span
                        style={{
                          fontFamily:
                            "var(--font-mono, 'Geist Mono Variable', monospace)",
                          fontSize: 11.5,
                          color: "var(--muted)",
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        {file.size.toLocaleString()} bytes
                      </span>
                    </span>
                    {!hash ? (
                      <small
                        style={{
                          margin: 0,
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          flexWrap: "wrap",
                        }}
                      >
                        <span
                          className="status-chip"
                          data-tone="bad"
                          style={{
                            fontSize: 11,
                            padding: "1px 7px",
                            borderRadius: 999,
                            border:
                              "1px solid color-mix(in srgb, var(--bad) 45%, var(--line))",
                            background:
                              "color-mix(in srgb, var(--bad) 12%, transparent)",
                            color: "var(--bad)",
                          }}
                        >
                          Excluded
                        </span>
                        <span style={{ color: "var(--muted)" }}>
                          unsupported or sensitive name
                        </span>
                      </small>
                    ) : matches.length ? (
                      <small
                        style={{
                          margin: 0,
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          flexWrap: "wrap",
                        }}
                      >
                        <span
                          className="status-chip"
                          data-tone="warn"
                          style={{
                            fontSize: 11,
                            padding: "1px 7px",
                            borderRadius: 999,
                            border:
                              "1px solid color-mix(in srgb, var(--warn) 45%, var(--line))",
                            background:
                              "color-mix(in srgb, var(--warn) 12%, transparent)",
                            color: "var(--warn)",
                          }}
                        >
                          Duplicate
                        </span>
                        <span style={{ color: "var(--muted)" }}>
                          Identical to {matches.join(", ")}
                        </span>
                      </small>
                    ) : null}
                  </span>
                </label>
              );
            })}
          </div>

          <div
            style={{
              display: "grid",
              gap: 8,
              padding: 10,
              borderRadius: 12,
              border: "1px solid var(--line)",
              background: "var(--soft)",
            }}
          >
            <div className="row between" style={{ gap: 8, flexWrap: "wrap" }}>
              <small
                style={{
                  color: "var(--ink)",
                  margin: 0,
                  fontVariantNumeric: "tabular-nums",
                  fontWeight: 520,
                }}
              >
                {selected.length} selected · {total.toLocaleString()} bytes
              </small>
              <small
                style={{
                  color: "var(--muted)",
                  margin: 0,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {Math.round(sizePct)}% of 30 MB limit
              </small>
            </div>
            <div
              role="progressbar"
              aria-label="Selection size"
              aria-valuemin={0}
              aria-valuemax={LIMIT}
              aria-valuenow={total}
              style={{
                height: 5,
                borderRadius: 999,
                background: "var(--surface)",
                overflow: "hidden",
                border: "1px solid var(--line)",
              }}
            >
              <div
                style={{
                  height: "100%",
                  width: `${sizePct}%`,
                  background: sizePct > 90 ? "var(--bad)" : "var(--accent)",
                  transition: "width 200ms cubic-bezier(0.16, 1, 0.3, 1)",
                }}
              />
            </div>

            <div className="row wrap" style={{ gap: 6 }}>
              <button
                type="button"
                className="primary"
                disabled={!selected.length || busy}
                onClick={() =>
                  run(async () => {
                    const out = await archive(
                      await Promise.all(
                        selected.map(async (f, i) => ({
                          name: i + 1 + "-" + f.name,
                          bytes: await f.arrayBuffer(),
                        })),
                      ),
                    );
                    download("resources.zip", out);
                    tell(
                      "Verified " +
                        selected.length +
                        " entries. Download requested.",
                    );
                  })
                }
              >
                <Archive size={14} aria-hidden />
                Download ZIP
              </button>
              {selected.length > 0 &&
                selected.every((f) => /\.csv$/i.test(f.name)) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        if (total > 2000000)
                          throw Error("Choose up to 2 MB of CSV.");
                        const result = combine(
                          await Promise.all(
                            selected.map(async (f, i) => ({
                              name: i + 1 + "-" + f.name,
                              text: await f.text(),
                            })),
                          ),
                        );
                        preview(result);
                      })
                    }
                  >
                    <FileSpreadsheet size={14} aria-hidden />
                    Map CSV columns
                  </button>
                )}
              {selected.length === 2 &&
                selected.every((f) => /\.(txt|md)$/i.test(f.name)) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        if (total > 500000)
                          throw Error("Choose up to 500 KB of text.");
                        const rows = compareText(
                          await selected[0].text(),
                          await selected[1].text(),
                        );
                        if (rows.length)
                          add(
                            "table",
                            {
                              board: makeBoard(
                                rows,
                                "Paragraph positions · " +
                                  selected.map((f) => f.name).join(" → "),
                                "table",
                              ),
                            },
                            item.id,
                            "Document changes",
                          );
                        else
                          tell(
                            "The text is identical after whitespace normalization.",
                          );
                      })
                    }
                  >
                    <FileText size={14} aria-hidden />
                    Compare paragraphs
                  </button>
                )}
            </div>
          </div>
        </>
      )}

      {merge && (
        <section
          aria-label="CSV merge preview"
          style={{
            display: "grid",
            gap: 8,
            padding: 12,
            borderRadius: 12,
            border: "1px solid var(--line)",
            background: "var(--surface)",
          }}
        >
          <strong>CSV column union</strong>
          <small style={{ color: "var(--muted)", margin: 0 }}>
            Columns match by exact heading. Missing fields stay blank.
          </small>
          <div style={{ display: "grid", gap: 4 }}>
            {merge.report.map((f) => (
              <div
                key={f.name}
                className="row between"
                style={{
                  gap: 8,
                  flexWrap: "wrap",
                  fontSize: 12,
                  padding: "4px 8px",
                  borderRadius: 8,
                  background: "var(--soft)",
                }}
              >
                <span style={{ fontVariantNumeric: "tabular-nums" }}>
                  {f.name} · {f.count} rows
                </span>
                <span
                  style={{
                    color: f.missing.length ? "var(--warn)" : "var(--accent)",
                  }}
                >
                  {f.missing.length
                    ? "Missing " + f.missing.join(", ")
                    : "All fields present"}
                </span>
              </div>
            ))}
          </div>
          <button
            type="button"
            className="primary"
            disabled={!merge.records.length}
            onClick={() =>
              add(
                "table",
                { board: makeBoard(merge.records, "CSV union", "table") },
                item.id,
                "Combined CSV",
              )
            }
          >
            Open {merge.records.length} rows · 0 excluded
          </button>
        </section>
      )}

      {pdf && (
        <section
          aria-label="PDF split options"
          style={{
            display: "grid",
            gap: 8,
            padding: 12,
            borderRadius: 12,
            border: "1px solid var(--line)",
            background: "var(--surface)",
          }}
        >
          <strong>Split PDF</strong>
          <div
            style={{
              display: "grid",
              gap: 8,
              gridTemplateColumns:
                "repeat(auto-fit, minmax(min(100%, 150px), 1fr))",
            }}
          >
            <label style={{ display: "grid", gap: 4 }}>
              Page range
              <input
                placeholder="All pages, or 1, 3-6"
                value={range}
                onChange={(e) => pages(e.target.value)}
              />
            </label>
            <label style={{ display: "grid", gap: 4 }}>
              Filename prefix
              <input value={prefix} onChange={(e) => name(e.target.value)} />
            </label>
          </div>
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const out = await splitPDF(
                  await selected[0].arrayBuffer(),
                  range,
                  prefix,
                );
                download("pages.zip", out.file);
                tell(
                  out.count +
                    " pages reopened and checked. Download requested.",
                );
              })
            }
          >
            <Split size={14} aria-hidden />
            Split PDF into ZIP
          </button>
        </section>
      )}

      {(busy || message) && (
        <div
          role={hasError && !busy ? "alert" : "status"}
          aria-live="polite"
          className="row"
          style={{
            gap: 8,
            alignItems: "center",
            padding: "8px 10px",
            borderRadius: 10,
            border:
              hasError && !busy
                ? "1px solid color-mix(in srgb, var(--bad) 45%, var(--line))"
                : "1px solid var(--line)",
            background:
              hasError && !busy
                ? "color-mix(in srgb, var(--bad) 10%, var(--soft))"
                : "var(--soft)",
            fontSize: 12.5,
          }}
        >
          {BITS ? (
            <StatusMark
              status={busy ? "running" : hasError ? "failed" : "done"}
              size={15}
              color="var(--accent)"
              doneColor="var(--accent)"
              errorColor="var(--bad)"
              strike={false}
            />
          ) : null}
          <span>{busy ? "Reading selection…" : message}</span>
        </div>
      )}
    </div>
  );
}
