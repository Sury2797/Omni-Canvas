import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Play,
  Search,
  Table2,
  TextCursorInput,
} from "lucide-react";
import { lookupPublic, sources, type Lookup, type Hit } from "../lib/lookup";
import { youtubeId } from "../lib/roomMedia";
import styles from "./PublicLookup.module.css";

type Props = Lookup & {
  bound?: string;
  browse?: (url: string) => void;
  saveRows?: (rows: Record<string, string>[], title: string) => void;
  compose?: (context: string) => string;
};

export function PublicLookup({
  label,
  source,
  query,
  bound,
  browse,
  saveRows,
  compose,
}: Props) {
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
  const [chosen, choose] = useState<Hit[]>([]);
  const pending = useRef<AbortController | null>(null);
  const provider = sources[source];
  const clean = (bound ?? term).trim();
  const video = source === "youtube" ? youtubeId(clean) : null;
  const problem =
    clean.length > 120
      ? "Shorten your public query to 120 characters."
      : bound !== undefined && clean.length < 2
        ? "Complete the linked fields to search."
        : source === "rates" && !/^[a-z]{3}$/i.test(clean)
          ? "Enter a three-letter currency code such as EUR."
          : source === "youtube" && /^https?:/i.test(clean) && !video
            ? "Enter a YouTube video link or a search phrase."
            : "";
  const search = async () => {
    if (pending.current || clean.length < 2 || problem) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setMessage("");
    try {
      const hits = await lookupPublic(
        source,
        clean,
        AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
      );
      if (controller.signal.aborted) return;
      setResult({ hits, time: new Date().toISOString(), query: clean });
      choose([]);
      if (!hits.some((h) => h.player === player)) setPlayer("");
      if (!hits.length) {
        setMessage("No matches. Try different terms.");
        setWatch(false);
      }
    } catch (e) {
      if (!controller.signal.aborted) {
        setMessage(
          e instanceof Error && e.message === "429"
            ? provider + " reached its request limit. Wait a minute and retry."
            : e instanceof Error && e.name === "TimeoutError"
              ? provider + " timed out. Retry when connected."
              : provider + " didn’t respond. Check the connection or retry.",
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
    if (!watch || busy || bound !== undefined) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 300000);
    return () => clearInterval(timer);
  }, [watch, busy, bound]);
  const matching = result?.query === clean;
  const hits = matching ? result.hits : [];
  const selected = chosen.length ? chosen : hits;
  const time = result ? new Date(result.time).toLocaleTimeString() : "";
  const playable =
    video && player === "https://www.youtube-nocookie.com/embed/" + video;
  return (
    <section className={styles.lookup} aria-label={label}>
      <label className={styles.caption}>
        {label !== provider + " · " + query.slice(0, 80) && (
          <strong>{label}</strong>
        )}
        {provider} ·{" "}
        {source === "weather"
          ? "City"
          : source === "rates"
            ? "Base currency"
            : source === "youtube"
              ? "Video link or search terms"
              : "Public search"}
        <input
          type="search"
          value={bound ?? term}
          readOnly={bound !== undefined}
          title={
            bound === undefined ? undefined : "Edit the linked fields above"
          }
          maxLength={120}
          disabled={busy}
          onChange={(e) => {
            setTerm(e.target.value);
            setWatch(false);
            setMessage("");
            if (source === "youtube") setPlayer("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.stopPropagation();
              if (video)
                setPlayer("https://www.youtube-nocookie.com/embed/" + video);
              else void search();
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
        ) : video ? (
          <>
            <button
              type="button"
              className="primary"
              onClick={() =>
                setPlayer(
                  playable
                    ? ""
                    : "https://www.youtube-nocookie.com/embed/" + video,
                )
              }
            >
              <Play aria-hidden size={15} />
              {playable ? "Close video" : "Play video"}
            </button>
            <a
              target="_blank"
              rel="noopener noreferrer"
              href={"https://www.youtube.com/watch?v=" + video}
            >
              Watch on YouTube <ArrowUpRight size={14} aria-hidden />
            </a>
          </>
        ) : (
          <button
            type="button"
            className="primary"
            disabled={clean.length < 2 || !!problem}
            onClick={search}
          >
            <Search aria-hidden size={15} />
            {source === "youtube"
              ? "Make search link"
              : matching
                ? "Refresh"
                : "Search"}
          </button>
        )}
        {bound === undefined &&
          source !== "youtube" &&
          matching &&
          hits.length > 0 && (
            <label>
              <input
                type="checkbox"
                checked={watch}
                disabled={busy}
                onChange={(e) => {
                  setWatch(e.target.checked);
                  choose([]);
                }}
              />
              Refresh every 5 min
            </label>
          )}
      </div>
      {playable && (
        <iframe
          title="YouTube video"
          src={player}
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
          sandbox="allow-scripts allow-same-origin allow-presentation"
        />
      )}
      <small role="status">
        {busy ? "Checking " + provider + "…" : problem || message}{" "}
        {matching && source !== "youtube" && (
          <>
            {hits.length} for “{result.query}” · {time}
            {hits.length > 1 &&
              (chosen.length
                ? " · " + chosen.length + " selected"
                : " · Select by number")}
          </>
        )}
      </small>
      {!video && result && hits.length > 0 && (
        <>
          {source !== "youtube" && (
            <div className={styles.row}>
              {saveRows && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    saveRows(
                      selected.map((hit) => ({
                        Title: hit.title,
                        Details: hit.detail ?? "",
                        Source: provider,
                        URL: hit.url,
                        Query: result.query,
                        Retrieved: result.time,
                        Notes: "",
                      })),
                      provider + " · " + result.query.slice(0, 45),
                    )
                  }
                >
                  <Table2 aria-hidden size={15} />
                  Save {selected.length} to table
                </button>
              )}
              {compose && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (!chosen.length && hits.length > 1) {
                      setMessage(
                        "Select the results you want to add to your draft.",
                      );
                      return;
                    }
                    setMessage(
                      compose(
                        provider +
                          " · " +
                          new Date(result.time).toLocaleString() +
                          "\n" +
                          selected
                            .map(
                              ({ title, detail }, index) =>
                                index +
                                1 +
                                ". " +
                                [title, detail]
                                  .filter(Boolean)
                                  .join(" — ")
                                  .replace(/\s+/g, " "),
                            )
                            .join("\n"),
                      ),
                    );
                  }}
                >
                  <TextCursorInput aria-hidden size={15} />
                  Use in prompt
                </button>
              )}
            </div>
          )}
          {hits.map((hit, i) => (
            <div key={hit.url + ":" + i} className={styles.hit}>
              <div className={styles.title}>
                {source !== "youtube" && hits.length > 1 && (
                  <button
                    type="button"
                    aria-label={"Select " + hit.title}
                    aria-pressed={chosen.includes(hit)}
                    disabled={busy}
                    onClick={() => {
                      setWatch(false);
                      setMessage("");
                      choose(
                        chosen.includes(hit)
                          ? chosen.filter((x) => x !== hit)
                          : [...chosen, hit],
                      );
                    }}
                  >
                    {chosen.includes(hit) ? (
                      <Check aria-hidden size={16} />
                    ) : (
                      i + 1
                    )}
                  </button>
                )}
                <a href={hit.url} target="_blank" rel="noopener noreferrer">
                  {hit.title} <ArrowUpRight size={14} aria-hidden />
                </a>
              </div>
              {hit.detail && <small>{hit.detail}</small>}
              {browse &&
                !hit.player &&
                ["links", "papers", "github"].includes(source) && (
                  <button type="button" onClick={() => browse(hit.url)}>
                    Open in reader
                  </button>
                )}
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
        </>
      )}
    </section>
  );
}
