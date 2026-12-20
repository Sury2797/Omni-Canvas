"use client";
import { Download, Paperclip, Reply, Table2, Upload } from "lucide-react";
import { useState } from "react";
import { makeBoard } from "../lib/board";
import { draft, readMail } from "../lib/mail";
import { download } from "../lib/workspace";
import StatusMark from "./bits/StatusMark";
import type { Host } from "./Tools";

const BITS = process.env.NEXT_PUBLIC_OMNI_BITS !== "off";
const CATEGORIES = [
  "All",
  "Interview",
  "Invoice",
  "Subscription",
  "Registration",
  "Possible reply",
];

type Mail = Awaited<ReturnType<typeof readMail>>;

export default function MailTool({ item, patch, add }: Host) {
  const d = item.data,
    [messages, show] = useState<Mail[]>([]),
    [status, tell] = useState(""),
    [busy, setBusy] = useState(false),
    [hasError, flagError] = useState(false),
    [filter, choose] = useState("All"),
    [search, find] = useState("");
  const selected = messages.filter(
    (m) =>
      (filter === "All" || m.categories.some((c) => c === filter)) &&
      (m.from + " " + m.subject + " " + m.text)
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const body = String(d.body || ""),
    to = String(d.to || ""),
    subject = String(d.subject || "");

  const counts = CATEGORIES.map((c) => ({
    name: c,
    count:
      c === "All"
        ? messages.length
        : messages.filter((m) => m.categories.some((x) => x === c)).length,
  }));

  async function open(input: File[]) {
    if (input.length > 40 || input.reduce((s, f) => s + f.size, 0) > 10000000) {
      flagError(true);
      tell("Select up to 40 files and 10 MB.");
      return;
    }
    setBusy(true);
    flagError(false);
    tell("Opening local messages…");
    const result = new Map<string, Mail>(),
      bad: string[] = [];
    for (const f of input) {
      try {
        const msg = await readMail(await f.arrayBuffer(), f.name);
        result.set(msg.id, msg);
      } catch {
        bad.push(f.name);
      }
    }
    show([...result.values()]);
    setBusy(false);
    flagError(bad.length > 0);
    tell(
      result.size +
        " distinct messages. " +
        (bad.length ? "Unable to open " + bad.join(", ") : ""),
    );
  }

  return (
    <div className="doc">
      <section
        aria-label="Local inbox import"
        style={{
          display: "grid",
          gap: 10,
          padding: 12,
          borderRadius: 12,
          border: "1px solid var(--line)",
          background: "color-mix(in srgb, var(--soft) 45%, var(--surface))",
        }}
      >
        <div className="row between" style={{ gap: 8, flexWrap: "wrap" }}>
          <strong style={{ fontSize: 13.5 }}>Local inbox</strong>
          <small style={{ color: "var(--muted)", margin: 0 }}>
            No account connected
          </small>
        </div>

        <label
          style={{
            display: "grid",
            gap: 6,
            padding: 10,
            borderRadius: 10,
            border: "1px dashed var(--line)",
            background: "var(--surface)",
            cursor: "pointer",
          }}
        >
          <span className="row" style={{ gap: 6, fontWeight: 520 }}>
            <Upload size={14} aria-hidden />
            Open .eml files
          </span>
          <input
            type="file"
            accept=".eml"
            multiple
            onChange={(e) => {
              void open(Array.from(e.target.files || []));
              e.target.value = "";
            }}
          />
        </label>

        <small style={{ color: "var(--muted)", margin: 0 }}>
          Imported messages stay in this tab until reload. Drafts and saved
          tables stay in the workspace.
        </small>

        {messages.length > 0 && (
          <>
            <div className="row wrap" style={{ gap: 6 }}>
              <input
                placeholder="Search loaded mail"
                aria-label="Search mail"
                style={{ flex: "1 1 160px" }}
                value={search}
                onChange={(e) => find(e.target.value)}
              />
              <select
                aria-label="Message category"
                value={filter}
                onChange={(e) => choose(e.target.value)}
              >
                {CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="row wrap" style={{ gap: 5 }}>
              {counts
                .filter((c) => c.name === "All" || c.count > 0 || filter === c.name)
                .map((c) => {
                  const active = filter === c.name;
                  return (
                    <button
                      key={c.name}
                      type="button"
                      className="ghost"
                      aria-pressed={active}
                      style={{
                        minHeight: 28,
                        padding: "2px 9px",
                        fontSize: 12,
                        borderRadius: 999,
                        border: active
                          ? "1px solid color-mix(in srgb, var(--accent) 45%, var(--line))"
                          : "1px solid var(--line)",
                        background: active
                          ? "color-mix(in srgb, var(--accent) 12%, var(--surface))"
                          : "var(--surface)",
                        color: active ? "var(--accent)" : "var(--muted)",
                        fontVariantNumeric: "tabular-nums",
                      }}
                      onClick={() => choose(c.name)}
                    >
                      {c.name} · {c.count}
                    </button>
                  );
                })}
            </div>

            <small style={{ color: "var(--muted)", margin: 0 }}>
              Keyword matches only · {selected.length} of {messages.length}.
              Verify dates and requests in the original.
            </small>

            {!selected.length ? (
              <div
                className="empty-card"
                style={{
                  border: "1px dashed var(--line)",
                  borderRadius: 10,
                  padding: 12,
                  color: "var(--muted)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                <span style={{ fontSize: 12.5 }}>
                  No messages match the current filter.
                </span>
                <button
                  type="button"
                  style={{ minHeight: 28, padding: "2px 9px", fontSize: 12 }}
                  onClick={() => {
                    find("");
                    choose("All");
                  }}
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <div style={{ display: "grid", gap: 6 }}>
                {selected.map((m) => (
                  <details
                    key={m.id}
                    style={{
                      border: "1px solid var(--line)",
                      borderRadius: 10,
                      padding: "8px 10px",
                      background: "var(--surface)",
                    }}
                  >
                    <summary
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        flexWrap: "wrap",
                        fontWeight: 520,
                      }}
                    >
                      <span style={{ minWidth: 0 }}>
                        {m.subject} · {m.from}
                      </span>
                      {m.attachments.length > 0 && (
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            fontSize: 11,
                            padding: "1px 7px",
                            borderRadius: 999,
                            border: "1px solid var(--line)",
                            background: "var(--soft)",
                            color: "var(--muted)",
                            fontVariantNumeric: "tabular-nums",
                          }}
                        >
                          <Paperclip size={11} aria-hidden />
                          {m.attachments.length}
                        </span>
                      )}
                    </summary>
                    <div style={{ display: "grid", gap: 6, marginTop: 8 }}>
                      <small style={{ color: "var(--muted)", margin: 0 }}>
                        {m.date} · {m.name} · {m.attachments.length} attachments
                      </small>
                      <pre
                        style={{
                          margin: 0,
                          padding: 8,
                          borderRadius: 8,
                          background: "var(--soft)",
                          fontSize: 12.5,
                        }}
                      >
                        {m.text || "No plain text body"}
                      </pre>
                      {messages.some((v) => v.reply === m.id) && (
                        <small
                          style={{
                            margin: 0,
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            padding: "2px 8px",
                            borderRadius: 999,
                            border:
                              "1px solid color-mix(in srgb, var(--accent) 35%, var(--line))",
                            background:
                              "color-mix(in srgb, var(--accent) 10%, var(--soft))",
                            color: "var(--ink)",
                            width: "fit-content",
                          }}
                        >
                          A later response exists in these messages.
                        </small>
                      )}
                      <button
                        type="button"
                        style={{ width: "fit-content" }}
                        onClick={() =>
                          add(
                            "mail",
                            {
                              to: m.from,
                              subject: "Re: " + m.subject,
                              thread: m.id,
                            },
                            item.id,
                            "Reply draft",
                          )
                        }
                      >
                        <Reply size={13} aria-hidden />
                        Draft reply
                      </button>
                    </div>
                  </details>
                ))}
              </div>
            )}

            <button
              type="button"
              disabled={!selected.length}
              style={{ width: "fit-content" }}
              onClick={() =>
                add(
                  "table",
                  {
                    board: makeBoard(
                      selected.map((m) => ({
                        Subject: m.subject,
                        From: m.from,
                        Date: m.date,
                        Source: m.name,
                        Thread: m.id,
                        Categories: m.categories.join(", "),
                      })),
                      "Selected local messages",
                      "table",
                    ),
                  },
                  item.id,
                  "Mail index",
                )
              }
            >
              <Table2 size={14} aria-hidden />
              Save visible headers
            </button>
          </>
        )}
      </section>

      <section
        aria-label="Unsent draft composer"
        style={{
          display: "grid",
          gap: 10,
          padding: 12,
          borderRadius: 12,
          border: "1px solid var(--line)",
          background: "var(--surface)",
        }}
      >
        <div className="row between" style={{ gap: 8, flexWrap: "wrap" }}>
          <h3 style={{ margin: 0, fontSize: 14, fontWeight: 620 }}>
            Unsent draft
          </h3>
          <span
            className="status-chip"
            data-tone="muted"
            style={{
              fontSize: 11.5,
              padding: "2px 9px",
              borderRadius: 999,
              border: "1px solid var(--line)",
              background: "var(--soft)",
              color: "var(--muted)",
            }}
          >
            Draft only · nothing sent
          </span>
        </div>

        {!!d.thread && (
          <small style={{ color: "var(--muted)", margin: 0 }}>
            Source · {String(d.thread)}
          </small>
        )}

        <label style={{ display: "grid", gap: 4 }}>
          To
          <input
            type="email"
            placeholder="person@example.org"
            value={to}
            onChange={(e) => patch({ to: e.target.value })}
          />
        </label>
        <label style={{ display: "grid", gap: 4 }}>
          Subject
          <input
            maxLength={220}
            value={subject}
            onChange={(e) => patch({ subject: e.target.value })}
          />
        </label>
        <label style={{ display: "grid", gap: 4 }}>
          <span className="row between" style={{ gap: 8 }}>
            <span>Body</span>
            <span
              style={{
                fontSize: 11.5,
                color: "var(--muted)",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {body.length.toLocaleString()} / 30,000
            </span>
          </span>
          <textarea
            maxLength={30000}
            style={{ minHeight: 120 }}
            value={body}
            onChange={(e) => patch({ body: e.target.value })}
          />
        </label>
        <button
          type="button"
          className="primary"
          style={{ width: "fit-content" }}
          onClick={() => {
            try {
              download(
                "draft.eml",
                new Blob([draft(to, subject, body)], {
                  type: "message/rfc822",
                }),
              );
              flagError(false);
              tell("Download requested. No mail was sent.");
            } catch (e) {
              flagError(true);
              tell((e as Error).message);
            }
          }}
        >
          <Download size={14} aria-hidden />
          Download unsent draft
        </button>
      </section>

      {status && (
        <div
          role={hasError ? "alert" : "status"}
          aria-live="polite"
          className="row"
          style={{
            gap: 8,
            alignItems: "center",
            padding: "8px 10px",
            borderRadius: 10,
            border: hasError
              ? "1px solid color-mix(in srgb, var(--bad) 45%, var(--line))"
              : "1px solid var(--line)",
            background: hasError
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
          <span>{status}</span>
        </div>
      )}
    </div>
  );
}
