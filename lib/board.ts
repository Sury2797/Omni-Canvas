import {product} from "./air";
import Papa from "papaparse";

type Fields = Record<string, string>;
type BoardRow = {
  id: string;
  values: Fields;
  note?: string;
  original?: Fields;
  duplicates?: Fields[];
  comparison?: { matched: string[]; gaps: string[] };
};
type Plan = {
  id: string;
  start: string;
  time: string;
  zone: string;
  minutes: number;
  tasks: string[];
};
type Criterion = "India" | "Remote";
export type BoardData = {
  lookupNote?: string;
  resultSettings?: Record<number, string>;
  kind: "jobs" | "inventory" | "table";
  source: string;
  loaded: string;
  columns: string[];
  rows: BoardRow[];
  selected: string[];
  duplicates: number;
  search: string;
  filters: {
    India?: boolean | "Unknown" | "No";
    Remote?: boolean | "Unknown" | "No";
    excludeSenior?: boolean;
    low?: boolean;
    selected?: boolean;
    maxYears?: number;
    since?: number;
  };
  focus?: Criterion;
  focusValue?: "Unknown" | "No" | true;
  threshold: number;
  stock: string;
  quantities: Record<string, number>;
  groupBy: string;
  stages?: Record<string, string>;
  sound?: {
    field: string;
    scale: "Major" | "Minor" | "Pentatonic";
    tempo: number;
    reverse: boolean;
  };
  mode:
    | "kanban"
    | "sound"
    | "table"
    | "compare"
    | "plan"
    | "reorder"
    | "export"
    | "import";
  plan?: Plan;
};

export function safeURL(value: string) {
  try {
    const url = new URL(value);
    if (/^https?:$/.test(url.protocol) && !url.username && !url.password)
      return url.href;
  } catch {
    return undefined;
  }
}
const jobColumns = [
  "Title",
  "Company",
  "India",
  "Remote",
  "Seniority",
  "Location",
  "Posted",
  "URL",
  "Description",
];
const normalized = (v: string) => v.trim().replace(/\s+/g, " ").toLowerCase();
const safeKey = (key: string) =>
  !!key &&
  key.length <= 100 &&
  !Object.hasOwn(Object.prototype, key) &&
  key !== "prototype";

function jobKeys(v: Fields) {
  const keys: string[] = [];
  const url = safeURL(v.URL);
  if (url) {
    const link = new URL(url);
    for (const k of [...link.searchParams.keys()])
      if (/^utm_|^ref$/i.test(k)) link.searchParams.delete(k);
    keys.push(link.href);
  }
  const identity = [v.Company, v.Title, v.Location].map(normalized);
  if (identity.every((x) => x && x !== "unknown"))
    keys.push(JSON.stringify(identity));
  if (v.ID && v.Company) keys.push("id:" + v.Company + ":" + v.ID);
  return keys;
}

export function makeBoard(
  input: Fields[],
  source: string,
  kind: BoardData["kind"],
  schema: string[] = [],
): BoardData {
  const keys = [...new Set([...schema,...input.flatMap(Object.keys)])].filter(safeKey);
  const defaults =
    kind === "jobs"
      ? jobColumns
      : kind === "inventory"
        ? ["Item", "Stock"]
        : ["Name", "Value"];
  const columns =
    kind === "jobs"
      ? [...new Set([...defaults, ...keys])]
      : keys.length
        ? keys
        : defaults;
  const rows: BoardRow[] = [];
  const seen = new Map<string, BoardRow>();
  for (const record of input) {
    const values = Object.fromEntries(
      columns.map((key) => [key, String(record[key] ?? "").trim()]),
    );
    const identities = kind === "jobs" ? jobKeys(values) : [];
    const existing = identities.map((key) => seen.get(key)).find(Boolean);
    const row = existing ?? { id: crypto.randomUUID(), values };
    if (existing) {
      (existing.duplicates ??= []).push(values);
      for (const key of ["India", "Remote"] as const) {
        if (verdict(existing.values[key], key) !== verdict(values[key], key)) {
          existing.original ??= { ...existing.values };
          existing.values[key] = "Unknown";
        }
      }
    } else rows.push(row);
    for (const key of identities) seen.set(key, row);
  }
  return {
    kind,
    source,
    loaded: new Date().toISOString(),
    columns,
    rows,
    selected: [],
    duplicates: input.length - rows.length,
    search: "",
    filters: {},
    threshold: 5,
    quantities: {},
    stock:
      columns.find((k) =>
        /^(stock|on[ _-]?hand|quantity|qty|units|in[ _-]?stock|available)$/i.test(
          k,
        ),
      ) ?? "",
    groupBy: kind === "jobs" ? "India" : columns[0],
    mode: "table",
  };
}

export function parseCSV(
  text: string,
  source: string,
  kind: BoardData["kind"],
) {
  if (text.length > 1_000_000) throw new Error("Choose a CSV under 1 MB.");
  const parsed = Papa.parse<string[]>(text, {
    skipEmptyLines: "greedy",
    delimitersToGuess: [",", ";", "\t"],
  });
  const [header, ...body] = parsed.data;
  if (
    parsed.errors.length ||
    !header ||
    !body.length ||
    body.some((r) => r.length !== header.length)
  )
    throw new Error(
      "Include a header and complete rows with the same number of fields.",
    );
  if (body.length > 2000 || header.length > 50)
    throw new Error("Import up to 2,000 rows and 50 columns at a time.");
  const fields = header
    .map((v) => v.trim())
    .map((v) =>
      kind === "jobs"
        ? (jobColumns.find((k) => normalized(k) === normalized(v)) ?? v)
        : v,
    );
  if (
    !fields.every(safeKey) ||
    new Set(fields.map(normalized)).size !== header.length
  )
    throw new Error(
      "Give each field a unique, non-reserved name of up to 100 characters.",
    );
  return makeBoard(
    body.map((row) =>
      Object.fromEntries(fields.map((name, i) => [name, row[i]])),
    ),
    source,
    kind,
  );
}

export function editCell(
  data: BoardData,
  id: string,
  field: string,
  value: string,
): BoardData {
  if (!data.columns.includes(field)) return data;
  return {
    ...data,
    rows: data.rows.map((row) =>
      row.id === id
        ? {
            ...row,
            original: row.original ?? row.values,
            comparison: undefined,
            values: { ...row.values, [field]: value },
          }
        : row,
    ),
  };
}

export function verdict(value: string, field: Criterion = "India") {
  if (field === "India" && /^(remote|on[- ]?site)$/i.test(value.trim()))
    return "Unknown";
  if (/^(yes|true|confirmed|eligible|remote)$/i.test(value.trim()))
    return "Yes";
  if (/^(no|false|excluded|ineligible|on[- ]?site)$/i.test(value.trim()))
    return "No";
  return "Unknown";
}

export function stockValue(value: string | undefined) {
  return value &&
    /^\d+$/.test(value.trim()) &&
    Number.isSafeInteger(Number(value))
    ? Number(value)
    : undefined;
}

export function visibleRows(data: BoardData) {
  const f = data.filters;
  const term = normalized(data.search);
  const ids = new Set(data.selected);
  return data.rows.filter(({ values: v, id }) => {
    if (f.selected && !ids.has(id)) return false;
    for (const key of ["India", "Remote"] as const) {
      if (
        f[key] &&
        verdict(v[key] ?? "", key) !== (f[key] === true ? "Yes" : f[key])
      )
        return false;
    }
    if (
      f.excludeSenior &&
      /\b(senior|sr|lead|staff|principal|director|manager|head)\b/i.test(
        v.Seniority + " " + v.Title,
      )
    )
      return false;
    if (f.low && (stockValue(v[data.stock]) ?? Infinity) >= data.threshold)
      return false;
    if (f.maxYears != null) {
      const match = (v.Experience || v.Description || "").match(
        /\b(\d+)\s*(?:\+|[-–]\s*\d+)?\s*(?:years?|yrs?)\b/i,
      );
      if (!match || Number(match[1]) > f.maxYears) return false;
    }
    if (
      f.since != null &&
      (!/T.*(?:Z|[+-]\d\d:?\d\d)$/.test(v.Posted) ||
        !(
          Date.parse(v.Posted) >= f.since &&
          Date.parse(v.Posted) <= f.since + 86400000
        ))
    )
      return false;
    return !term || Object.values(v).some((x) => normalized(x).includes(term));
  });
}

export function reorder(data: BoardData) {
  return visibleRows(data).flatMap((row) => {
    const stock = stockValue(row.values[data.stock]);
    if (stock === undefined || stock >= data.threshold) return [];
    return [
      {
        ...row,
        stock,
        quantity: data.quantities[row.id] ?? data.threshold - stock,
      },
    ];
  });
}

export function groups(data: BoardData, field: string) {
  const totals = new Map<string, number>();
  for (const row of visibleRows(data)) {
    const label = row.values[field]?.trim() || "Unknown";
    totals.set(label, (totals.get(label) ?? 0) + 1);
  }
  return Array.from(totals, ([label, value]) => ({ label, value })).sort(
    (a, b) => b.value - a.value,
  );
}

export const lessons: Record<string, string> = {
  Kotlin: "https://kotlinlang.org/docs/kotlin-tour-welcome.html",
  "Jetpack Compose":
    "https://developer.android.com/develop/ui/compose/tutorial",
  Java: "https://dev.java/learn/",
  Coroutines: "https://developer.android.com/kotlin/coroutines",
  Room: "https://developer.android.com/training/data-storage/room",
  Hilt: "https://developer.android.com/training/dependency-injection/hilt-android",
  Testing: "https://developer.android.com/training/testing",
};

export function compareCV(data: BoardData, text: string) {
  if (!text.trim() || !data.selected.length)
    throw new Error("Select listings and provide CV text first.");
  const vocabulary = [
    ...Object.keys(lessons),
    "MVVM",
    "Gradle",
    "Retrofit",
    "Firebase",
    "Git",
    "SQL",
    "React",
    "TypeScript",
    "JavaScript",
    "Python",
    "GraphQL",
    "REST",
    "Dagger",
    "JUnit",
    "Flutter",
    "Swift",
    "Figma",
  ];
  const rows = data.rows.map((row) => {
    if (!data.selected.includes(row.id)) return row;
    const matched: string[] = [],
      gaps: string[] = [];
    const v = row.values;
    const description = [v.Description, v.Skills, v.Requirements, v.Title].join(
      " ",
    );
    for (const skill of vocabulary) {
      const pattern = new RegExp(
        "\\b" +
          (skill === "Jetpack Compose" ? "(?:Jetpack\\s+)?Compose" : skill) +
          "\\b",
        "i",
      );
      if (pattern.test(description))
        (pattern.test(text) ? matched : gaps).push(skill);
    }
    return { ...row, comparison: { matched, gaps } };
  });
  return { ...data, rows };
}

export function exportSnapshot(data: BoardData, columns = data.columns) {
  const rows = data.selected.length
    ? data.rows.filter((r) => data.selected.includes(r.id))
    : visibleRows(data);
  return {
    ids: rows.map((r) => r.id),
    columns,
    values: rows.map((r) => columns.map((c) => r.values[c] ?? "")),
    source: data.source,
    loaded: data.loaded,
  };
}

export function createPlan(data: BoardData, start: string, zone: string): Plan {
  const gaps = [
    ...new Set(
      data.rows
        .filter((r) => data.selected.includes(r.id))
        .flatMap((r) => r.comparison?.gaps ?? []),
    ),
  ];
  const topics = gaps.length ? gaps : ["Kotlin", "Jetpack Compose", "Testing"];
  const activities = [
    "Run a tutorial example",
    "Rebuild the example from memory",
    "Replace sample data with a local file",
    "Add an empty state",
    "Validate malformed input",
    "Write a regression test",
    "Measure the slowest step",
    "Simplify the implementation",
    "Test with larger inputs",
    "Add failure recovery",
    "Explain one design decision",
    "Document the result",
  ];
  const count = Math.min(3, topics.length);
  const tasks = Array.from(
    { length: 12 },
    (_, i) => activities[Math.floor(i / count)] + " · " + topics[i % count],
  );
  return {
    id: crypto.randomUUID(),
    start,
    zone,
    time: "09:00",
    minutes: 45,
    tasks: [
      ...tasks,
      "Connect the examples into one working feature",
      "Record a walkthrough and update portfolio evidence",
    ],
  };
}

function localInstant(day: number, zone: string) {
  const format = new Intl.DateTimeFormat("sv-SE", {
    timeZone: zone,
    dateStyle: "short",
    timeStyle: "medium",
  });
  let instant = day;
  for (let i = 0; i < 4; i++) {
    const offset =
      day - Date.parse(format.format(instant).replace(" ", "T") + "Z");
    if (!offset) return instant;
    instant += offset;
  }
  throw new Error("Choose a time that exists on every study day.");
}
function fold(line: string) {
  let bytes = 0,
    result = "";
  const enc = new TextEncoder();
  for (const c of line) {
    const size = enc.encode(c).length;
    if (bytes + size > 75) {
      result += "\r\n ";
      bytes = 1;
    }
    result += c;
    bytes += size;
  }
  return result;
}
export function calendar(plan: Plan) {
  const start = Date.parse(plan.start + "T" + plan.time + ":00Z");
  if (
    !Number.isFinite(start) ||
    new Date(start).toISOString().slice(0, 16) !==
      plan.start + "T" + plan.time ||
    !Number.isInteger(plan.minutes) ||
    plan.minutes < 1 ||
    plan.minutes > 720 ||
    !plan.tasks.every((t) => t.trim()) ||
    !/^[\w-]+$/.test(plan.id)
  )
    throw new Error(
      "Check the date, start time, duration (1–720 minutes) and daily tasks.",
    );
  const stamp = (ms: number) =>
    new Date(ms).toISOString().replace(/[-:]/g, "").replace(".000", "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//"+product+"//Study Plan//EN",
  ];
  plan.tasks.forEach((text, i) => {
    const time = localInstant(start + 86400000 * i, plan.zone);
    const summary = text
      .replace(/([\\;,])/g, "\\$1")
      .replace(/\r\n?|\n/g, "\\n");
    lines.push(
      "BEGIN:VEVENT",
      "UID:" + plan.id + "-" + i + "@omni.local",
      "DTSTAMP:" + stamp(Date.now()),
      "DTSTART:" + stamp(time),
      "DTEND:" + stamp(time + plan.minutes * 60000),
      "SUMMARY:" + summary,
      "END:VEVENT",
    );
  });
  return [...lines, "END:VCALENDAR", ""].map(fold).join("\r\n");
}

export function boardCommand(
  data: BoardData,
  text: string,
): { answer: string; data?: BoardData } | null {
  const t = normalized(text);
  if (
    /\b(send|email|buy|purchase|submit|every|daily|schedule|monitor|publish|share|delete|don't|do not)\b/.test(
      t,
    )
  )
    return null;
  if (/\b(kanban|application stages)\b/.test(t))
    return {
      answer: "Showing personal tracking stages.",
      data: { ...data, mode: "kanban" },
    };
  if (/\b(sonify|music|sonification|audition)\b/.test(t))
    return {
      answer: "Choose a numeric field and press Audition.",
      data: { ...data, mode: "sound" },
    };
  const jobs = data.kind === "jobs";
  const count = /\b(how many|count|number of|total)\b/.test(t);
  const india = /\bindia(n)?\b/.test(t);
  const remote = /\bremote\b/.test(t);
  const field = india ? "India" : remote ? "Remote" : undefined;
  const selectedOnly = /\b(selected|selection|shortlisted)\b/.test(t);
  const rows = visibleRows(data).filter(
    (row) => !selectedOnly || data.selected.includes(row.id),
  );
  const criterion = /\b(unknown|unconfirmed|unspecified)\b/.test(t)
    ? "Unknown"
    : /\b(excluded|ineligible|non[- ]remote|not remote)\b/.test(t)
      ? "No"
      : true;
  const filters = { ...data.filters };
  const next: BoardData = { ...data, mode: "table", filters };
  const result = () => ({
    data: next,
    answer:
      "Showing " +
      visibleRows(next).length +
      " of " +
      data.rows.length +
      " loaded rows.",
  });
  if (/\b(clear|reset|remove) (all |the )?filters?\b|^show all[.!]?$/.test(t)) {
    next.filters = {};
    next.search = "";
    next.focus = undefined;
    return result();
  }
  if (/\b(excel|xlsx|pdf|zip|export)\b/.test(t)) {
    if (t.includes("selected") && !data.selected.length)
      return { answer: "Select the rows to export first." };
    return {
      answer: "Review the rows and columns before downloading.",
      data: { ...data, mode: "export" },
    };
  }
  if (jobs && /\b(14[- ]day|two[- ]week|study plan|calendar)\b/.test(t)) {
    const now = new Date();
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return {
      answer:
        "Review the plan and save a calendar file. No events have been added.",
      data: {
        ...data,
        mode: "plan",
        plan:
          data.plan ?? createPlan(data, now.toLocaleDateString("sv-SE"), zone),
      },
    };
  }
  if (
    jobs &&
    /\b(cv|resume|skill gaps?|tutorials?)\b/.test(t) &&
    /\b(compare|show|add|match|find|check)\b/.test(t)
  )
    return {
      answer: "Compare selected roles with CV text privately on this device.",
      data: { ...data, mode: "compare" },
    };
  if (
    data.kind === "inventory" &&
    /\b(low stock|stock|reorder|threshold)\b/.test(t)
  ) {
    if (!data.stock) return { answer: "Choose a stock column first." };
    const amount = t.match(
      /(?:below|under|threshold(?: to)?|less than)\s+(\d+)\b/,
    );
    if (amount) {
      next.threshold = Number(amount[1]);
      next.quantities = {};
    }
    if (/draft|order form/.test(t)) next.mode = "reorder";
    filters.low = true;
    if (count)
      return {
        answer:
          visibleRows(next).length +
          " below " +
          next.threshold +
          " of " +
          rows.length +
          " visible rows.",
      };
    return result();
  }
  if (
    /^(find|search|fetch|look up)\b/.test(t) &&
    !count &&
    !/last 24 hours/.test(t)
  )
    return null;
  if (count && field && data.columns.includes(field)) {
    const yes = rows.filter(
      (r) => verdict(r.values[field], field) === "Yes",
    ).length;
    const no = rows.filter(
      (r) => verdict(r.values[field], field) === "No",
    ).length;
    return {
      answer:
        field +
        " · " +
        yes +
        " confirmed, " +
        no +
        " excluded, " +
        (rows.length - yes - no) +
        " unknown out of " +
        rows.length +
        " visible rows.",
      data: { ...data, focus: field, focusValue: criterion },
    };
  }
  if (count && /\b(rows?|roles?|listings?|jobs?|items?)\b/.test(t) && !field)
    return {
      answer: rows.length + " visible of " + data.rows.length + " loaded.",
    };
  const removeSenior =
    /\b(remove|exclude|without|hide|drop|no|filter out)\b.*\b(senior|sr)\b/.test(
      t,
    );
  const those = /\b(keep|only|show|filter)\b.*\b(those|these|them)\b/.test(t);
  const filter = /\b(keep|only|show|filter)\b/.test(t);
  if (jobs && removeSenior) filters.excludeSenior = true;
  if (those && !field && !data.focus && !data.selected.length)
    return {
      answer: "Which records should I keep? Select rows or name a filter.",
    };
  if (those && !field) {
    if (data.focus) filters[data.focus] = data.focusValue ?? true;
    else filters.selected = true;
  }
  if (jobs && /last 24 hours/.test(t)) filters.since = Date.now() - 86400000;
  if (
    jobs &&
    /years?/.test(t) &&
    /remove|exclude|at most|maximum|under/.test(t)
  ) {
    const years = t.match(/\b(\d+|two)\s+years?/);
    if (years) filters.maxYears = years[1] === "two" ? 2 : Number(years[1]);
  }
  if (filter && india && data.columns.includes("India"))
    filters.India = criterion;
  if (filter && remote && data.columns.includes("Remote"))
    filters.Remote = criterion;
  if (filter && /\bselected\b/.test(t)) filters.selected = true;
  if (JSON.stringify(filters) !== JSON.stringify(data.filters) || those)
    return result();
  return null;
}
