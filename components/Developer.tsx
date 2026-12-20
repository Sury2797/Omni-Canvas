"use client";
import {
  action,
  createLibrary,
  defineComponent,
  useTriggerAction,
} from "@openuidev/react-lang";
import {Renderer} from "./Air";
import { Check, Copy } from "lucide-react";
import { useMemo, useState } from "react";
import { z } from "zod";
import { makeBoard } from "../lib/board";
import { inspectJson, jsonForm, jsonRows, operations } from "../lib/structured";
import LatticeLoader from "./bits/LatticeLoader";
import StatusMark from "./bits/StatusMark";
import type { Host } from "./Tools";

const BITS = process.env.NEXT_PUBLIC_OMNI_BITS !== "off";

const Control = defineComponent({
  name: "Control",
  props: z.object({ label: z.string(), action: action() }),
  description: "Invoke a registered local action",
  component: function Trigger({ props }) {
    const trigger = useTriggerAction();
    return (
      <button
        type="button"
        onClick={() => trigger(props.label, undefined, props.action)}
      >
        {props.label}
      </button>
    );
  },
});

const Actions = defineComponent({
  name: "Actions",
  props: z.object({
    visible: z.boolean(),
    count: z.number(),
    children: z.array(Control.ref),
  }),
  description: "Inspect the local source",
  component: ({ props, renderNode }) => (
    <div className="doc">
      <div className="row wrap">{renderNode(props.children)}</div>
      {props.visible && (
        <small
          role="status"
          aria-live="polite"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "4px 10px",
            borderRadius: 999,
            border: "1px solid color-mix(in srgb, var(--accent) 35%, var(--line))",
            background: "color-mix(in srgb, var(--accent) 10%, var(--soft))",
            color: "var(--ink)",
            width: "fit-content",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {props.count} editable scalar fields · null values are preserved.
        </small>
      )}
    </div>
  ),
});

const library = createLibrary({
  root: "Actions",
  components: [Actions, Control],
});

const controls = `root = Actions($detail, info.count, [inspect, close, form, table, help])
$detail = false
info = Query("describe", {}, {count: 0})
asForm = Mutation("create_form", {})
asTable = Mutation("create_table", {})
inspect = Control("Inspect", @Set($detail, true))
close = Control("Hide details", @Reset($detail))
form = Control("Make editable form", @Run(asForm))
table = Control("Open table", @Run(asTable))
help = Control("Which view?", @ToAssistant("Which view suits this data?"))`;

function Spec({ text }: { text: string }) {
  const [draft, edit] = useState("");
  const [copied, setCopied] = useState(false);

  let ops: ReturnType<typeof operations>;
  try {
    ops = operations(text);
  } catch {
    return (
      <div
        className="empty-card"
        style={{
          border: "1px dashed var(--line)",
          borderRadius: 12,
          padding: "14px 16px",
          background: "color-mix(in srgb, var(--soft) 40%, transparent)",
          color: "var(--muted)",
        }}
      >
        <p style={{ margin: 0 }}>
          Paste an OpenAPI 3 JSON document with a paths object. External
          references are not resolved.
        </p>
      </div>
    );
  }

  async function copyDraft() {
    try {
      await navigator.clipboard.writeText(draft);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: 8 }}>
      <small
        style={{
          color: "var(--muted)",
          margin: 0,
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          padding: "3px 9px",
          borderRadius: 999,
          border: "1px solid var(--line)",
          background: "var(--soft)",
          width: "fit-content",
        }}
      >
        Request preview only · no body, credentials, or network call
      </small>

      {!ops.length ? (
        <div
          className="empty-card"
          style={{
            border: "1px dashed var(--line)",
            borderRadius: 12,
            padding: 14,
            color: "var(--muted)",
          }}
        >
          <p style={{ margin: 0 }}>No operations found in this specification.</p>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {ops.slice(0, 80).map((o) => (
            <details
              key={o.name}
              style={{
                border: "1px solid var(--line)",
                borderRadius: 12,
                padding: "8px 12px",
                background: "var(--surface)",
              }}
            >
              <summary
                style={{
                  fontFamily:
                    "var(--font-mono, 'Geist Mono Variable', monospace)",
                  fontSize: 12.5,
                  fontWeight: 550,
                }}
              >
                {o.name}
              </summary>
              {o.params ? (
                <form
                  className="doc"
                  style={{ marginTop: 10, gap: 8 }}
                  onSubmit={(e) => {
                    e.preventDefault();
                    let url = o.name;
                    const params = new URLSearchParams();
                    const data = new FormData(e.currentTarget);
                    o.params?.forEach((p, i) => {
                      const value = String(data.get(String(i)) || "");
                      if (p.in === "path")
                        url = url.replace(
                          "{" + p.name + "}",
                          encodeURIComponent(value),
                        );
                      else if (value) params.append(p.name, value);
                    });
                    setCopied(false);
                    edit(url + (params.size ? "?" + params : ""));
                  }}
                >
                  <div
                    style={{
                      display: "grid",
                      gap: 8,
                      gridTemplateColumns:
                        "repeat(auto-fit, minmax(min(100%, 170px), 1fr))",
                    }}
                  >
                    {o.params.map((p, i) => {
                      const list =
                        p.schema.enum ||
                        (p.schema.type === "boolean"
                          ? ["true", "false"]
                          : null);
                      const isReq = p.required || p.in === "path";
                      const props = {
                        name: String(i),
                        required: isReq,
                      };
                      return (
                        <label
                          key={i}
                          style={{
                            display: "grid",
                            gap: 4,
                            padding: 8,
                            borderRadius: 8,
                            border: "1px solid var(--line)",
                            background:
                              "color-mix(in srgb, var(--soft) 50%, var(--surface))",
                            fontSize: 12,
                          }}
                        >
                          <span
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 6,
                              flexWrap: "wrap",
                            }}
                          >
                            <span style={{ fontWeight: 550 }}>
                              {p.name} · {p.in} · {p.schema.type}
                            </span>
                            {isReq && (
                              <span
                                style={{
                                  fontSize: 10.5,
                                  color: "var(--accent)",
                                  textTransform: "uppercase",
                                  letterSpacing: "0.04em",
                                }}
                              >
                                Required
                              </span>
                            )}
                          </span>
                          {list ? (
                            <select {...props}>
                              <option value="">Choose…</option>
                              {list.map((v) => (
                                <option key={v}>{v}</option>
                              ))}
                            </select>
                          ) : (
                            <input
                              {...props}
                              type={
                                p.schema.type === "string" ? "text" : "number"
                              }
                              step={p.schema.type === "integer" ? 1 : "any"}
                            />
                          )}
                        </label>
                      );
                    })}
                  </div>
                  <button type="submit" className="primary">
                    Preview request
                  </button>
                </form>
              ) : (
                <small style={{ color: "var(--muted)", display: "block", marginTop: 6 }}>
                  Unsupported or referenced parameters.
                </small>
              )}
            </details>
          ))}
        </div>
      )}

      {draft && (
        <div
          style={{
            border: "1px solid var(--line)",
            borderRadius: 10,
            padding: 10,
            background: "var(--soft)",
            display: "grid",
            gap: 6,
          }}
        >
          <div className="row between" style={{ gap: 6 }}>
            <small style={{ color: "var(--muted)", margin: 0 }}>
              Preview URL
            </small>
            <button
              type="button"
              aria-label="Copy request preview"
              onClick={() => void copyDraft()}
              style={{ minHeight: 28, padding: "2px 8px", fontSize: 12 }}
            >
              {copied ? (
                <Check size={12} aria-hidden />
              ) : (
                <Copy size={12} aria-hidden />
              )}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <pre style={{ margin: 0, fontSize: 12 }}>{draft}</pre>
        </div>
      )}
    </div>
  );
}

export default function Developer({ item, add, patch, answer }: Host) {
  const d = item.data,
    mode = String(
      d.mode ||
        (/github|repos/i.test(String(d.query))
          ? "GitHub"
          : /openapi/i.test(String(d.query))
            ? "OpenAPI"
            : "JSON"),
    );
  const text = String(d.text || ""),
    [error, tell] = useState(""),
    [busy, set] = useState(false);

  const provider = useMemo(
    () => ({
      describe: async () => ({ count: inspectJson(text).entries.length }),
      create_form: async () => {
        try {
          add("generated", jsonForm(text), item.id, "JSON editor");
        } catch (e) {
          tell((e as Error).message);
        }
        return {};
      },
      create_table: async () => {
        try {
          add(
            "table",
            { board: makeBoard(jsonRows(text), "Local JSON", "table") },
            item.id,
            "JSON copy",
          );
        } catch (e) {
          tell((e as Error).message);
        }
        return {};
      },
    }),
    [text, item.id, add],
  );

  let valid = false;
  if (mode === "JSON" && text)
    try {
      inspectJson(text);
      valid = true;
    } catch {}

  async function github(login: string) {
    if (!/^[a-z0-9][a-z0-9-]{0,38}$/i.test(login))
      return tell("Check the GitHub username.");
    set(true);
    tell("");
    try {
      const res = await fetch(
        "https://api.github.com/users/" +
          login +
          "/repos?per_page=100&sort=updated",
        {
          credentials: "omit",
          referrerPolicy: "no-referrer",
          signal: AbortSignal.timeout(15000),
        },
      );
      if (!res.ok)
        throw Error(
          "GitHub returned " +
            res.status +
            ". Check the username or try later.",
        );
      const rows = z
        .array(
          z.object({
            name: z.string(),
            html_url: z.string(),
            language: z.string().nullable(),
            updated_at: z.string(),
            archived: z.boolean(),
          }),
        )
        .parse(await res.json());
      if (!rows.length) return tell("No public repositories returned.");
      add(
        "table",
        {
          board: makeBoard(
            rows.map((r) => ({
              Repository: r.name,
              Language: r.language || "Unknown",
              Updated: r.updated_at,
              Archived: r.archived ? "Yes" : "No",
              URL: r.html_url,
            })),
            "GitHub · " + login + " · first 100 public repositories",
            "table",
          ),
        },
        item.id,
        login + " / public",
      );
    } catch (e) {
      tell((e as Error).message.slice(0, 150));
    } finally {
      set(false);
    }
  }

  return (
    <div className="doc">
      <div
        role="group"
        aria-label="Developer tool mode"
        style={{
          display: "inline-flex",
          gap: 2,
          padding: 3,
          borderRadius: 10,
          border: "1px solid var(--line)",
          background: "var(--soft)",
          width: "fit-content",
          flexWrap: "wrap",
        }}
      >
        {["JSON", "OpenAPI", "GitHub"].map((m) => {
          const active = m === mode;
          return (
            <button
              key={m}
              type="button"
              className="ghost"
              aria-pressed={active}
              style={{
                borderRadius: 7,
                padding: "4px 12px",
                minHeight: 30,
                background: active ? "var(--surface)" : "transparent",
                color: active ? "var(--accent)" : "var(--muted)",
                borderColor: active ? "var(--line)" : "transparent",
                fontWeight: active ? 600 : 450,
              }}
              onClick={() => {
                tell("");
                patch({ mode: m });
              }}
            >
              {m}
            </button>
          );
        })}
      </div>

      {mode === "GitHub" ? (
        <form
          className="doc"
          style={{
            padding: 12,
            borderRadius: 12,
            border: "1px solid var(--line)",
            background: "color-mix(in srgb, var(--soft) 45%, var(--surface))",
          }}
          onSubmit={(e) => {
            e.preventDefault();
            void github(
              String(new FormData(e.currentTarget).get("login")).trim(),
            );
          }}
        >
          <label style={{ display: "grid", gap: 6, fontWeight: 550 }}>
            Public GitHub username
            <input name="login" required placeholder="octocat" />
          </label>
          <small style={{ color: "var(--muted)", margin: 0 }}>
            Sends this username to api.github.com and reads up to 100 public
            repositories. Private access is off.
          </small>
          <div className="row wrap" style={{ gap: 10, alignItems: "center" }}>
            <button type="submit" className="primary" disabled={busy}>
              {busy ? "Checking…" : "Read repositories"}
            </button>
            {busy &&
              (BITS ? (
                <LatticeLoader
                  label="Reading repositories"
                  pattern="orbit"
                  grid={3}
                  cellSize={4}
                  fontSize={12.5}
                  color="var(--accent)"
                  showTimer
                />
              ) : (
                <small role="status">Reading public repositories…</small>
              ))}
          </div>
        </form>
      ) : (
        <>
          <div style={{ display: "grid", gap: 6 }}>
            <div className="row between" style={{ gap: 8, flexWrap: "wrap" }}>
              <label
                htmlFor={`dev-json-${item.id}`}
                style={{ fontWeight: 550 }}
              >
                JSON source · edits stay local
              </label>
              {mode === "JSON" && (
                <span
                  aria-live="polite"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 12,
                    padding: "2px 9px",
                    borderRadius: 999,
                    border: "1px solid var(--line)",
                    background: "var(--soft)",
                    color: !text
                      ? "var(--muted)"
                      : valid
                        ? "var(--accent)"
                        : "var(--bad)",
                  }}
                >
                  {BITS ? (
                    <StatusMark
                      status={!text ? "pending" : valid ? "done" : "failed"}
                      size={13}
                      color="var(--muted)"
                      doneColor="var(--accent)"
                      errorColor="var(--bad)"
                      strike={false}
                    />
                  ) : null}
                  {!text ? "Empty" : valid ? "Valid JSON" : "Invalid JSON"}
                </span>
              )}
            </div>
            <textarea
              id={`dev-json-${item.id}`}
              spellCheck={false}
              maxLength={200000}
              value={text}
              style={{
                fontFamily:
                  "var(--font-mono, 'Geist Mono Variable', monospace)",
                fontSize: 12.5,
                minHeight: 150,
              }}
              onChange={(e) => {
                patch({ text: e.target.value });
                tell("");
              }}
              placeholder="Paste JSON without tokens or secrets"
            />
          </div>

          {mode === "OpenAPI" ? (
            <Spec text={text} />
          ) : valid ? (
            <div
              style={{
                border: "1px solid var(--line)",
                borderRadius: 12,
                padding: 12,
                background:
                  "color-mix(in srgb, var(--soft) 45%, var(--surface))",
              }}
            >
              <Renderer
                library={library}
                response={controls}
                publishObservability={false}
                toolProvider={provider}
                onAction={() =>
                  answer(
                    Array.isArray(JSON.parse(text))
                      ? "Use a table to sort and filter records. Use a form to preserve nested values."
                      : "Use a form for typed fields and nested objects. A table gives you a flat copy.",
                  )
                }
              />
            </div>
          ) : text ? (
            <div
              role="status"
              style={{
                border: "1px solid color-mix(in srgb, var(--bad) 40%, var(--line))",
                borderRadius: 10,
                padding: "8px 12px",
                background: "color-mix(in srgb, var(--bad) 10%, var(--soft))",
                fontSize: 12.5,
              }}
            >
              Check JSON syntax, nesting and precision. Quote long numeric IDs.
            </div>
          ) : (
            <div
              className="empty-card"
              style={{
                border: "1px dashed var(--line)",
                borderRadius: 12,
                padding: "14px 16px",
                background: "color-mix(in srgb, var(--soft) 35%, transparent)",
                color: "var(--muted)",
              }}
            >
              <p style={{ margin: 0, fontSize: 13 }}>
                Paste JSON to inspect fields and open it as an editable form or
                flat table.
              </p>
            </div>
          )}
        </>
      )}

      {error && (
        <div
          role="alert"
          style={{
            border: "1px solid color-mix(in srgb, var(--bad) 45%, var(--line))",
            borderLeft: "3px solid var(--bad)",
            borderRadius: 10,
            padding: "8px 12px",
            background: "color-mix(in srgb, var(--bad) 10%, var(--soft))",
            fontSize: 13,
          }}
        >
          {error}
        </div>
      )}
    </div>
  );
}
