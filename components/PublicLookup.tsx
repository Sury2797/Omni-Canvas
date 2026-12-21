import { useEffect, useEffectEvent, useRef, useState } from "react";
import { lookupPublic, sources, type Lookup, type Hit } from "../lib/lookup";
import styles from "./PublicLookup.module.css";

export function PublicLookup({ label, source, query }: Lookup) {
  const [term, setTerm] = useState(query);
  const [result, setResult] = useState<{
    hits: Hit[];
    time: string;
    query: string;
  }>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [player, setPlayer] = useState("");
  const [watch, setWatch] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const provider = sources[source];
  const search = async () => {
    if (pending.current || term.trim().length < 2) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setMessage("");
    try {
      const hits = await lookupPublic(
        source,
        term.trim(),
        AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
      );
      if (controller.signal.aborted) return;
      setResult({
        hits,
        time: new Date().toLocaleTimeString(),
        query: term.trim(),
      });
      if (!hits.some((h) => h.player === player)) setPlayer("");
      if (!hits.length) setMessage("No matches. Try different terms.");
    } catch {
      if (!controller.signal.aborted) {
        setMessage(
          provider + " didn’t respond. Check the connection or retry.",
        );
        setWatch(false);
      }
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setBusy(false);
      }
    }
  };
  useEffect(
    () => () => {
      pending.current?.abort();
      pending.current = null;
    },
    [],
  );
  const refresh = useEffectEvent(search);
  useEffect(() => {
    if (!watch || busy) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 300000);
    return () => clearInterval(timer);
  }, [watch, busy]);
  return (
    <section className={styles.lookup} aria-label={label}>
      <label>
        {provider} ·{" "}
        {source === "weather"
          ? "City"
          : source === "rates"
            ? "Base currency (3 letters)"
            : "Public search"}
        <input
          type="search"
          value={term}
          maxLength={120}
          disabled={busy}
          onChange={(e) => {
            setTerm(e.target.value);
            setWatch(false);
            setMessage("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.stopPropagation();
              void search();
            }
          }}
        />
      </label>
      <div className={styles.row}>
        {busy ? (
          <button
            type="button"
            onClick={() => {
              pending.current?.abort();
              setWatch(false);
              setMessage("Stopped.");
            }}
          >
            Stop
          </button>
        ) : (
          <button
            type="button"
            disabled={term.trim().length < 2}
            onClick={search}
          >
            {source === "youtube"
              ? "Make search link"
              : result?.query === term.trim()
                ? "Refresh"
                : "Search"}
          </button>
        )}
        {source !== "youtube" &&
          result?.query === term.trim() &&
          result.hits.length > 0 && (
            <label>
              <input
                type="checkbox"
                checked={watch}
                onChange={(e) => setWatch(e.target.checked)}
              />{" "}
              Refresh every 5 min
            </label>
          )}
      </div>
      <small role="status">
        {busy ? "Checking " + provider + "…" : message}{" "}
        {result && source !== "youtube" && (
          <>
            {" "}
            {result.hits.length} for “{result.query}” · {result.time}
          </>
        )}
      </small>
      {result?.hits.map((hit) => (
        <div key={hit.url} className={styles.hit}>
          <a href={hit.url} target="_blank" rel="noopener noreferrer">
            {hit.title} ↗
          </a>
          {hit.detail && <small>{hit.detail}</small>}
          {hit.player && (
            <button
              type="button"
              onClick={() =>
                setPlayer(player === hit.player ? "" : hit.player!)
              }
            >
              {player === hit.player ? "Close video" : "Play video"}
            </button>
          )}
          {player && player === hit.player && (
            <iframe
              title={hit.title}
              src={player}
              referrerPolicy="no-referrer"
              allowFullScreen
              sandbox="allow-scripts allow-same-origin allow-presentation"
            />
          )}
        </div>
      ))}
    </section>
  );
}
