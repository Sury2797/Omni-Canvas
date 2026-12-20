"use client";
import { get, update } from "idb-keyval";
import { lazy, Suspense, useEffect, useState } from "react";
import { Download, FolderOpen, Trash2 } from "lucide-react";
import { download, uid } from "../lib/workspace";
import { Button } from "./Button";
import StatusMark from "./bits/StatusMark";

const Folder = lazy(() => import("./bits/Folder"));
const List = lazy(() => import("./bits/AnimatedList"));
const Counter = lazy(() => import("./bits/Counter"));
const SpecularButton = lazy(() => import("./bits/SpecularButton"));

type Artifact = {
  id: string;
  name: string;
  file: Blob;
  created: number;
  count: number;
};

const key = "omni.verified.exports.v1";
const event = "omni:files";

export async function remember(name: string, file: Blob, count: number) {
  if (file.size > 20_000_000) throw Error("Too large for history");
  const item = { id: uid(), name, file, count, created: Date.now() };
  await update<Artifact[]>(key, (old) => [item, ...(old || [])].slice(0, 10));
  window.dispatchEvent(new Event(event));
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return bytes.toLocaleString() + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(2) + " MB";
}

export default function Artifacts({ theme = "dark" }: { theme?: string }) {
  const [files, setFiles] = useState<Artifact[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, select] = useState("");
  const [confirmId, setConfirmId] = useState("");
  const [removing, setRemoving] = useState(false);

  const bits = process.env.NEXT_PUBLIC_OMNI_BITS !== "off";
  const light = theme === "light";
  const accentHex = light ? "#4d6b00" : "#a2cc16";
  const baseHex = light ? "#b6c2a2" : "#3a4526";
  const inkHex = light ? "#111812" : "#f4f8eb";

  useEffect(() => {
    let active = true;
    const refresh = () =>
      get<Artifact[]>(key)
        .then((result) => {
          if (active) setFiles(result || []);
        })
        .catch(() => {
          if (active) setError("Browser storage unavailable.");
        });
    refresh();
    window.addEventListener(event, refresh);
    return () => {
      active = false;
      window.removeEventListener(event, refresh);
    };
  }, []);

  const chosen = files.find((x) => x.id === selected) ?? files[0];
  const confirming = !!chosen && confirmId === chosen.id;

  const entries = files.map(({ id, name, file, created, count }) => ({
    id,
    title: name,
    description: count + " rows · " + new Date(created).toLocaleString(),
    meta: formatBytes(file.size),
  }));

  const plain = (
    <select
      aria-label="Saved export"
      value={chosen?.id || ""}
      onChange={(e) => {
        select(e.target.value);
        setConfirmId("");
      }}
    >
      {entries.map((x) => (
        <option key={x.id} value={x.id}>
          {x.title} · {x.description}
        </option>
      ))}
    </select>
  );

  async function removeSelected() {
    if (!chosen || removing) return;
    setRemoving(true);
    setError("");
    try {
      await update<Artifact[]>(key, (old) =>
        (old || []).filter((x) => x.id !== chosen.id),
      );
      setConfirmId("");
      setNotice("Removed " + chosen.name + " from this browser.");
      window.dispatchEvent(new Event(event));
    } catch {
      setError("Could not remove this copy. Check browser storage settings.");
    } finally {
      setRemoving(false);
    }
  }

  return (
    <section className="doc artifacts">
      <div className="row between artifacts-head">
        <div className="row">
          <StatusMark
            status={error ? "failed" : files.length ? "done" : "pending"}
            label={null}
            size={18}
            color="var(--muted)"
            doneColor="var(--accent)"
            errorColor="var(--bad)"
            strike={false}
          />
          <strong>Saved exports</strong>
        </div>
        <span className="drawer-count badge-count" aria-label={files.length + " saved exports"}>
          {bits ? (
            <Suspense fallback={files.length}>
              <Counter
                value={files.length}
                fontSize={16}
                fontWeight={600}
                textColor="var(--accent)"
                intro={false}
              />
            </Suspense>
          ) : (
            files.length
          )}
        </span>
      </div>

      {error && (
        <p role="alert" className="row">
          <StatusMark
            status="failed"
            label={null}
            size={16}
            errorColor="var(--bad)"
            strike={false}
          />
          <span>{error}</span>
        </p>
      )}
      {notice && (
        <p aria-live="polite" className="status-chip" data-tone="ok">
          {notice}
        </p>
      )}

      {!chosen ? (
        <div className="drawer-empty empty-card artifacts-empty">
          <FolderOpen aria-hidden="true" />
          <p>Export a board as XLSX, PDF or ZIP to keep a copy here.</p>
        </div>
      ) : (
        <>
          {bits ? (
            <Suspense fallback={plain}>
              <div className="folder-shelf">
                <Folder
                  items={entries.slice(0, 3)}
                  size={0.85}
                  color={accentHex}
                  draggable={false}
                  zoomOnClick={false}
                  onItemClick={(_, i) => {
                    if (files[i]) {
                      select(files[i].id);
                      setConfirmId("");
                    }
                  }}
                />
              </div>
              <div className="export-list">
                <AnimatedFiles
                  entries={entries}
                  accentColor={accentHex}
                  choose={(id) => {
                    select(id);
                    setConfirmId("");
                  }}
                />
              </div>
            </Suspense>
          ) : (
            plain
          )}

          <div className="artifacts-detail">
            <strong>{chosen.name}</strong>
            <div className="row wrap artifacts-meta">
              <span className="status-chip" data-tone="muted">
                {formatBytes(chosen.file.size)} · {chosen.file.size.toLocaleString()} bytes
              </span>
              <span className="status-chip" data-tone="accent">{chosen.count} rows</span>
            </div>
            <small>{new Date(chosen.created).toLocaleString()}</small>
          </div>

          <div className="row wrap artifacts-actions">
            {bits ? (
              <Suspense
                fallback={
                  <Button
                    type="button"
                    variant="default"
                    onClick={() => download(chosen.name, chosen.file)}
                  >
                    <Download aria-hidden="true" />
                    Download again
                  </Button>
                }
              >
                <SpecularButton
                  type="button"
                  size="sm"
                  radius={10}
                  tint={accentHex}
                  tintOpacity={light ? 0.14 : 0.18}
                  textColor={inkHex}
                  lineColor={accentHex}
                  baseColor={baseHex}
                  onClick={() => download(chosen.name, chosen.file)}
                >
                  <Download aria-hidden="true" />
                  Download again
                </SpecularButton>
              </Suspense>
            ) : (
              <Button
                type="button"
                variant="default"
                onClick={() => download(chosen.name, chosen.file)}
              >
                <Download aria-hidden="true" />
                Download again
              </Button>
            )}

            {!confirming && (
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={() => {
                  setConfirmId(chosen.id);
                  setNotice("");
                }}
              >
                <Trash2 aria-hidden="true" />
                Remove copy
              </Button>
            )}
          </div>

          {confirming && (
            <div
              className="inline-confirm"
              role="group"
              aria-label="Confirm removing export copy"
            >
              <small>
                Remove this browser copy? Your downloaded file stays on disk.
              </small>
              <div className="row wrap confirm-row">
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  disabled={removing}
                  onClick={() => void removeSelected()}
                >
                  {removing ? "Removing…" : "Confirm remove"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={removing}
                  onClick={() => setConfirmId("")}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      <small>
        Last ten verified board exports in this browser profile, up to 20 MB
        each.
      </small>
    </section>
  );
}

function AnimatedFiles({
  entries,
  accentColor,
  choose,
}: {
  entries: { id: string; title: string; description: string; meta: string }[];
  accentColor: string;
  choose: (id: string) => void;
}) {
  return (
    <List
      items={entries}
      selectOnHover={false}
      maxHeight={224}
      width="100%"
      accentColor={accentColor}
      onItemSelect={(_, i) => choose(entries[i].id)}
    />
  );
}
