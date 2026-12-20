export type Row = Record<string, string>;
export type Search = {
  query: string;
  limit: number;
  window: "week" | "day" | "seven" | "all";
};
export type Result = { rows: Row[]; message: string };
export type Data = Record<string, unknown>;

export function jobDefaults(s: string): Search {
  const query = s
    .replace(
      /\b(?:show|me|please|seek|find|for|search|openings?|roles?|jobs?|posted|remote|this week|in the|past|last|24 hours?|today|every|weekday[s]?|at 9 am|india time|\d+)\b/gi,
      " ",
    )
    .replace(/[.?!]+$/, "")
    .trim()
    .replace(/\s+/g, " ");
  return {
    query,
    limit: Math.min(
      Number(s.match(/\b(\d+)\s+(?!hours?|days?)/i)?.[1]) || 30,
      100,
    ),
    window: /24\s*h|today/i.test(s)
      ? "day"
      : /this week/i.test(s)
        ? "week"
        : /7 days|last week/i.test(s)
          ? "seven"
          : "all",
  };
}

export class ServiceError extends Error {}
export function data(v: unknown): Data {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Data) : {};
}
export function text(v: unknown) {
  return typeof v === "string"
    ? v
        .slice(0, 16000)
        .replace(/<[^>]{0,1024}>/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"')
        .replace(/&#0?39;|&apos;/g, "'")
        .replace(/&nbsp;|\s+/g, " ")
        .trim()
        .slice(0, 2800)
    : "";
}
function link(v: unknown) {
  try {
    const u = new URL(String(v));
    if (u.protocol === "https:" && !u.password && !u.username) return u.href;
  } catch {}
  return "";
}
export async function read(
  url: string,
  fetcher: typeof fetch,
  init: RequestInit = {},
) {
  const response = await fetcher(url, {
    signal: AbortSignal.timeout(18000),
    cache: "no-store",
    redirect: "error",
    headers: { "User-Agent": "OmniCanvas/1.0 (local desktop research tool)" },
    ...init,
  });
  if (!response.ok) throw new ServiceError("HTTP " + response.status);
  let size = 0;
  const stream = response.body?.pipeThrough(
    new TransformStream({
      transform(chunk, controller) {
        size += chunk.byteLength;
        if (size > 6_000_000) throw new ServiceError("Response too large");
        controller.enqueue(chunk);
      },
    }),
  );
  const body = data(await new Response(stream).json());
  return { status: response.status, body };
}

async function collect(
  urls: Record<string, string>,
  parse: (source: string, body: Data) => Row[],
  fetcher: typeof fetch,
  stage?: (message: string) => void,
) {
  stage?.("Searching " + Object.keys(urls).join(" and "));
  const parts = await Promise.all(
    Object.entries(urls).map(async ([source, url]) => {
      try {
        const { body } = await read(url, fetcher);
        const rows = parse(source, body);
        stage?.(
          source +
            " returned " +
            rows.length +
            (rows.length === 1 ? " record" : " records"),
        );
        return { rows, source };
      } catch (err) {
        const code = String(data(data(err).cause).code ?? "");
        const reason =
          err instanceof ServiceError
            ? err.message
            : /^[A-Z_0-9]{3,50}$/.test(code)
              ? code
              : err instanceof Error && err.name === "TimeoutError"
                ? "timeout"
                : err instanceof SyntaxError
                  ? "invalid JSON"
                  : "network or response error";
        stage?.(source + " unavailable");
        return {
          rows: [],
          source: source + " unavailable (" + reason + ")",
          failed: true,
        };
      }
    }),
  );
  const message = parts.map((p) => p.source).join(" · ");
  if (parts.every((p) => p.failed)) throw new ServiceError(message);
  return { rows: parts.flatMap((p) => p.rows), message };
}

function jobRow(d: Data, Source: string, now: number): Row | null {
  const URL = link(d.url || d.job_url || d.jobUrl || d.apply_link || d.link);
  const Title = text(d.title || d.jobTitle || d.job_title);
  const Company = text(
    d.company_name || d.companyName || data(d.company).name || d.company,
  );
  if (!URL || !Title || !Company || Date.parse(String(d.expiryDate)) <= now)
    return null;
  const Description = text(
    d.jobDescription || d.description || d.job_description || d.jobExcerpt,
  );
  const remote = Source === "Remotive" || Source === "Jobicy";
  const Location =
    text(
      d.candidate_required_location || d.jobGeo || d.location || d.job_location,
    ) || "Unknown";
  const explicit =
    d.remote === true ||
    d.is_remote === true ||
    /\bremote\b/i.test(Location + " " + Title);
  const Remote = remote
    ? "Yes"
    : d.remote === false ||
        d.is_remote === false ||
        /\b(?:hybrid|on[- ]?site|not remote)\b/i.test(Location + " " + Title)
      ? "No"
      : explicit
        ? "Yes"
        : "Unknown";
  const India =
    /\b(?:except|excluding|outside|not (?:in|from))\b.*\bindia\b/i.test(
      Location,
    )
      ? "No"
      : /\bindia\b/i.test(Location) ||
          (remote && /^(?:worldwide|anywhere|global)$/i.test(Location))
        ? "Yes"
        : /^(?:EU|USA?|United States|Europe|Canada|UK)(?: only)?$/i.test(
              Location,
            )
          ? "No"
          : "Unknown";
  const label = text(d.jobLevel || d.seniority);
  const Seniority =
    /\b(?:sr|senior|staff|lead|principal|director|head|manager)\b/i.test(
      label + " " + Title,
    )
      ? "Senior"
      : label ||
        (/\b(?:jr|junior|entry|intern)\b/i.test(Title) ? "Junior" : "Unknown");
  const stamp = text(
    d.pubDate ||
      d.publication_date ||
      d.posted_at ||
      d.datePosted ||
      d.date_posted ||
      d.postedAt,
  );
  const ms = Date.parse(
    stamp.replace(/^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d)$/, "$1T$2Z"),
  );
  const Posted =
    Number.isFinite(ms) && ms <= now ? new Date(ms).toISOString() : "Unknown";
  return {
    Title,
    Company,
    Location,
    India,
    Remote,
    Seniority,
    Posted,
    URL,
    Description,
    Source,
  };
}
export function keyForJob(r: Row) {
  return [r.Title, r.Company, r.Location].join("|").trim().toLowerCase();
}
function unique(rows: Row[]) {
  const seen = new Set<string>();
  return rows.filter((r) => {
    const key = keyForJob(r);
    if (seen.has(r.URL) || seen.has(key)) return false;
    seen.add(r.URL);
    seen.add(key);
    return true;
  });
}
export function asJobs(values: unknown[], source: string, now: number) {
  return unique(
    values
      .map((v) => jobRow(data(v), source, now))
      .filter((r): r is Row => !!r),
  );
}
export async function searchJobs(
  { query, limit, window }: Search,
  now: number,
  fetcher: typeof fetch = fetch,
  stage?: (message: string) => void,
): Promise<Result> {
  const term = encodeURIComponent(query);
  const { rows, message } = await collect(
    {
      Jobicy: "https://jobicy.com/api/jobs?count=100&tag=" + term,
      Remotive: "https://remotive.com/api/remote-jobs?limit=100&search=" + term,
    },
    (source, body) => {
      if (!Array.isArray(body.jobs) || body.success === false)
        throw new ServiceError("Missing jobs");
      return asJobs(body.jobs, source, now);
    },
    fetcher,
    stage,
  );
  const day = 86400000;
  const ist = now + 19800000;
  const monday =
    ist - (ist % day) - ((new Date(ist).getUTCDay() + 6) % 7) * day - 19800000;
  const start =
    window === "day"
      ? now - day
      : window === "week"
        ? monday
        : window === "seven"
          ? now - 7 * day
          : 0;
  const terms = query.toLowerCase().split(/\s+/);
  const hits = unique(rows).filter((row) =>
    terms.every(
      (t) =>
        row.Title.toLowerCase().includes(t) ||
        (/\b(?:mobile|android|ios)\b/i.test(row.Title) &&
          row.Description.toLowerCase().includes(t)),
    ),
  );
  const unknown = hits.filter((r) => r.Posted === "Unknown").length;
  const list = hits
    .filter((row) => !start || Date.parse(row.Posted) >= start)
    .sort((a, b) => (Date.parse(b.Posted) || 0) - (Date.parse(a.Posted) || 0))
    .slice(0, limit);
  return {
    rows: list,
    message:
      list.length +
      " of " +
      limit +
      " · " +
      (limit - list.length) +
      " short · " +
      unknown +
      " dates unknown" +
      (start ? " (excluded) · since " + new Date(start).toISOString() : "") +
      " · " +
      message +
      " · checked " +
      new Date(now).toISOString(),
  };
}

export async function research(
  query: string,
  now: number,
  fetcher: typeof fetch = fetch,
  stage?: (message: string) => void,
): Promise<Result> {
  const term = encodeURIComponent(query);
  const result = await collect(
    {
      Wikipedia:
        "https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=" +
        term +
        "&format=json",
      Crossref:
        "https://api.crossref.org/works?rows=10&query.bibliographic=" +
        term +
        "&select=title,publisher,DOI,published,URL",
    },
    (Source, body) => {
      const wiki = Source === "Wikipedia";
      const entries = wiki ? data(body.query).search : data(body.message).items;
      if (!Array.isArray(entries)) throw new ServiceError("Missing items");
      return entries.flatMap((v) => {
        const d = data(v);
        const URL =
          wiki && Number.isInteger(d.pageid)
            ? "https://en.wikipedia.org/?curid=" + d.pageid
            : link(d.URL);
        const Title = text(Array.isArray(d.title) ? d.title[0] : d.title);
        const dates = data(d.published)["date-parts"];
        const DateLabel = wiki
          ? "Edited " + text(d.timestamp)
          : Array.isArray(dates) && Array.isArray(dates[0])
            ? "Published " + dates[0].join("-")
            : "Unknown";
        return URL && Title
          ? [
              {
                Title,
                Source,
                Evidence: wiki
                  ? text(d.snippet)
                  : [text(d.publisher), text(d.DOI)].join(" · "),
                Date: DateLabel,
                URL,
                Retrieved: new Date(now).toISOString(),
              },
            ]
          : [];
      });
    },
    fetcher,
    stage,
  );
  return {
    ...result,
    message:
      result.rows.length +
      " source records · " +
      result.message +
      " · " +
      new Date(now).toISOString(),
  };
}
