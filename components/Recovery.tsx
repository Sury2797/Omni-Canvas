"use client";
import { get, set, del } from "idb-keyval";
import { useState, useEffect, useRef } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { AirIcon } from "./ContextIcon";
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
  const saveButton = useRef<HTMLButtonElement>(null);
  const [copy, view] = useState<Snapshot>(),
    [error, tell] = useState(""),
    [status, setStatus] = useState<"idle" | "saving" | "saved" | "removed">(
      "idle",
    ),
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
      saveButton.current?.focus();
    } catch {
      tell("Could not remove restore point.");
    }
  }

  return (
    <section className="settings-recovery" aria-label="Local restore point">
      <button
        ref={saveButton}
        type="button"
        className="settings-action"
        aria-describedby="snapshot-note"
        disabled={status === "saving"}
        onClick={() => void savePoint()}
      >
        <AirIcon name="history" />
        {status === "saving"
          ? "Saving…"
          : copy
            ? "Replace restore point"
            : "Save restore point"}
      </button>
      <small id="snapshot-note">
        Keeps one local copy of tabs, records and drafts.
      </small>
      <span className="sr-only" role="status">
        {status === "saved"
          ? "Restore point saved locally."
          : status === "removed"
            ? "Restore point removed."
            : ""}
      </span>

      {copy && (
        <div className="recovery-meta">
          <p>
            Revision {copy.project.rev} ·{" "}
            {new Date(copy.created).toLocaleString()}
          </p>
          <small>
            Links, responses, playback, schedules and provider actions stay
            current.
          </small>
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
                    {t.title} · {t.items.length}{" "}
                    {t.items.length === 1 ? "tool" : "tools"}
                  </small>
                  {changed > 0 && <small>{changed} changed or removed</small>}
                </div>
              );
            })}
          </div>

          <div className="row wrap recovery-actions">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => restore(copy.project)}
            >
              <RotateCcw aria-hidden="true" />
              Restore tabs and layout
            </Button>
            {!confirmRemove && (
              <Button
                type="button"
                variant="ghost"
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
