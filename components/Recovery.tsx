"use client";
import { get, set, del } from "idb-keyval";
import { useState, useEffect } from "react";
import { History, RotateCcw, Save, Trash2 } from "lucide-react";
import type { Project } from "../lib/workspace";
import { Button } from "./Button";
import StatusMark from "./bits/StatusMark";

type Snapshot = { created: number; project: Project };

export function Recovery({
  project,
  restore,
}: {
  project: Project;
  restore: (p: Project) => void;
}) {
  const key = "snapshot." + project.id;
  const [copy, view] = useState<Snapshot>(),
    [error, tell] = useState(""),
    [status, setStatus] = useState<"idle" | "saving" | "saved" | "removed">("idle"),
    [confirmRemove, setConfirmRemove] = useState(false);

  const bits = process.env.NEXT_PUBLIC_OMNI_BITS !== "off";

  useEffect(() => {
    let active = true;
    get<Snapshot>(key)
      .then((s) => {
        if (active) view(s);
      })
      .catch(() => {
        if (active) tell("Unable to read restore point.");
      });
    return () => {
      active = false;
    };
  }, [key]);

  const markStatus = error
    ? "failed"
    : status === "saving"
      ? "running"
      : copy
        ? "done"
        : "pending";

  async function savePoint() {
    setStatus("saving");
    tell("");
    setConfirmRemove(false);
    try {
      const snapshot = { project, created: Date.now() };
      await set(key, snapshot);
      view(await get<Snapshot>(key));
      setStatus("saved");
    } catch {
      setStatus("idle");
      tell("Could not save a restore point. Check free space.");
    }
  }

  async function removePoint() {
    tell("");
    try {
      await del(key);
      view(undefined);
      setConfirmRemove(false);
      setStatus("removed");
    } catch {
      tell("Could not remove restore point.");
    }
  }

  return (
    <section className="doc drawer-section recovery-card" aria-label="Local restore point">
      <div className="row between recovery-head">
        <div className="row">
          {bits ? (
            <StatusMark
              status={markStatus}
              label={null}
              size={18}
              color="var(--muted)"
              doneColor="var(--accent)"
              errorColor="var(--bad)"
              strike={false}
            />
          ) : (
            <History aria-hidden="true" />
          )}
          <h3>Local restore point</h3>
        </div>
        {copy && (
          <span className="status-chip" data-tone="accent">Revision {copy.project.rev}</span>
        )}
      </div>

      <small>
        Save a single view of all tabs, records and drafts. Links, responses,
        media playback, schedules and provider actions stay current.
      </small>

      <div className="row wrap recovery-actions">
        <Button
          type="button"
          variant={copy ? "outline" : "subtle"}
          size="sm"
          disabled={status === "saving"}
          onClick={() => void savePoint()}
        >
          <Save aria-hidden="true" />
          {status === "saving"
            ? "Saving…"
            : copy
              ? "Replace restore point"
              : "Save restore point"}
        </Button>
      </div>

      {status === "saved" && (
        <small aria-live="polite">Restore point saved locally.</small>
      )}
      {status === "removed" && (
        <small aria-live="polite">Restore point removed.</small>
      )}

      {copy && (
        <div className="recovery-meta">
          <p>{new Date(copy.created).toLocaleString()}</p>
          <div className="recovery-tabs">
            {copy.project.tabs.map((t) => {
              const changed = t.items.filter(
                (i) =>
                  !project.tabs.some((tab) =>
                    tab.items.some((v) => v.id === i.id && v.rev === i.rev),
                  ),
              ).length;
              return (
                <div className="row between recovery-tab-row" key={t.id}>
                  <small>
                    {t.title} · {t.items.length} tools
                  </small>
                  <span
                    className="status-chip recovery-diff"
                    data-tone={changed > 0 ? "warn" : "ok"}
                    data-changed={changed > 0 ? "" : undefined}
                  >
                    {changed} changed or removed
                  </span>
                </div>
              );
            })}
          </div>

          <div className="row wrap recovery-actions">
            <Button
              type="button"
              variant="default"
              size="sm"
              onClick={() => restore(copy.project)}
            >
              <RotateCcw aria-hidden="true" />
              Restore tabs and layout
            </Button>
            {!confirmRemove && (
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={() => setConfirmRemove(true)}
              >
                <Trash2 aria-hidden="true" />
                Remove restore point
              </Button>
            )}
          </div>

          {confirmRemove && (
            <div
              className="inline-confirm"
              role="group"
              aria-label="Confirm removing restore point"
            >
              <small>Remove this saved restore point from this browser?</small>
              <div className="row wrap confirm-row">
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  onClick={() => void removePoint()}
                >
                  Confirm remove
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmRemove(false)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="row">
          {bits && (
            <StatusMark
              status="failed"
              label={null}
              size={16}
              errorColor="var(--bad)"
              strike={false}
            />
          )}
          <span>{error}</span>
        </p>
      )}
    </section>
  );
}
