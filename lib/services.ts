import { DatabaseSync } from "node:sqlite";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import Ajv from "ajv";
import addFormats from "ajv-formats";
import { z } from "zod";
import {
  asJobs,
  data,
  keyForJob,
  read,
  research,
  searchJobs,
  ServiceError,
  text,
  type Data,
  type Result,
  type Row,
  type Search,
} from "./services-search";

import { collection, searchInput } from "./catalog";
const uuid = z.uuid();
const query = z.string().trim().min(2).max(140);
const jobs = {
  query,
  limit: z.number().int().min(1).max(100),
  window: z.enum(["week", "day", "seven", "all"]),
};
const endpoint = {
  provider: z.string().regex(/^[\w.-]{1,80}$/),
  endpoint: z.string().regex(/^[a-zA-Z0-9_{}./:@~-]{1,240}$/),
};
const notes = z.array(z.string()).nullish();
const price = z.object({
  type: z.string(),
  amount: z.number().nonnegative(),
  currency: z.string(),
  notes,
  flatFee: z.number().nonnegative().nullish(),
});
// Current catalog amounts carry their own currency. Never infer USD.
function normalizePrice(raw: unknown) {
  const p = data(raw);
  const amount = data(p.amount);
  const fee = data(p.flatFee);
  const currency = amount.currency ?? p.currency;
  if (
    p.period != null ||
    (p.per != null && p.per !== 1) ||
    (p.currency != null && currency !== p.currency) ||
    [amount, fee].some(
      (m) =>
        (m.unit != null && m.unit !== "DOLLAR") ||
        (m.currency != null && m.currency !== currency),
    ) ||
    (p.tiers != null && (!Array.isArray(p.tiers) || p.tiers.length))
  )
    return null;
  return {
    ...p,
    currency,
    amount: amount.value ?? p.amount,
    flatFee: fee.value ?? p.flatFee,
  };
}
const candidate = z.object({
  ...endpoint,
  description: z.string().catch(""),
  providerName: z.string().catch(""),
  price: z.preprocess(normalizePrice, price.nullable()).catch(null),
});
const input = z.record(z.string(), z.unknown());
// Expose a bounded subset of TinyFish's optional filters. Other filters
// contain remote regexes that must never be compiled by the validator.
function searchSchema(schema: Data): Data {
  const props = data(schema.properties);
  const required = schema.required;
  if (
    schema.type !== "object" ||
    !Array.isArray(required) ||
    required.length !== 1 ||
    required[0] !== "query" ||
    data(props.query).type !== "string" ||
    Object.keys(schema).some(
      (k) =>
        ![
          "$schema",
          "type",
          "properties",
          "required",
          "additionalProperties",
        ].includes(k),
    )
  )
    fail("Search inputs changed. Inspect again later.");
  const properties = Object.fromEntries(
    Object.entries(props).filter(([k]) =>
      [
        "query",
        "domain_type",
        "language",
        "location",
        "recency_minutes",
      ].includes(k),
    ),
  );
  return { type: "object", required, properties, additionalProperties: false };
}
const inspect = candidate
  .extend({ inputSchema: input.nullish(), input: input.nullish(), notes })
  .transform(({ input, inputSchema, ...tool }) => {
    if (!input) return { ...tool, inputSchema: inputSchema ?? null };
    const groups = Object.entries(input).filter(
      ([key, spec]) =>
        ["pathParams", "queryParams", "body"].includes(key) &&
        spec != null &&
        Object.keys(data(spec)).length,
    );
    if (!groups.length || groups.some(([, s]) => !data(s).properties))
      return { ...tool, inputSchema: null };
    const properties = Object.fromEntries(
      groups.map(([key, s]) => [
        key,
        tool.provider === "tinyfish" &&
        tool.endpoint === "/free/search" &&
        key === "queryParams"
          ? searchSchema(data(s))
          : { ...data(s), type: "object", additionalProperties: false },
      ]),
    );
    const required = groups
      .filter(([, s]) => {
        const r = data(s).required;
        return Array.isArray(r) && r.length;
      })
      .map(([key]) => key);
    return {
      ...tool,
      inputSchema: {
        type: "object",
        properties,
        required,
        additionalProperties: false,
      },
      grouped: true,
    };
  });

function discoverTools(body: Data) {
  const results =
    body.results ?? data(body.data).results ?? body.tools ?? body.data;
  if (!Array.isArray(results)) fail("Monid did not return a tool list.");
  const tools: Tool[] = [];
  for (const raw of results) {
    const result = candidate.safeParse(raw);
    if (!result.success) continue;
    const tool = result.data;
    tools.push({ ...tool, providerName: tool.providerName || tool.provider });
    if (tools.length === 6) break;
  }
  if (results.length && !tools.length) {
    const first = candidate.safeParse(results[0]);
    const field = first.success
      ? ""
      : String(first.error.issues[0]?.path[0] ?? "record");
    fail("Monid returned an unsupported tool " + field + ".");
  }
  return tools;
}
const request = z.discriminatedUnion("action", [
  z.object({ action: z.literal("list") }),
  z.object({ action: z.literal("jobs"), ...jobs }),
  z.object({ action: z.literal("research"), query }),
  z.object({
    action: z.literal("schedule"),
    ...jobs,
    days: z.number().int().min(1).max(30),
  }),
  z.object({ action: z.literal("stop"), job: uuid }),
  z.object({ action: z.literal("discover"), query }),
  z.object({ action: z.literal("inspect"), ...endpoint }),
  z.object({
    action: z.literal("review"),
    quote: uuid,
    input,
    asJobs: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("run"),
    op: uuid,
    approveUSD: z.number().nonnegative(),
    input,
  }),
  z.object({ action: z.enum(["check", "revoke", "open"]), op: uuid }),
]);
export type Tool = z.infer<typeof candidate> & { discoveredRead?: boolean };
export type Quote = z.infer<typeof inspect> & { id: string; block: string };
export type Receipt = Result & {
  layout?: import("./result-layout").Layout;
  op: string;
  provider: string;
  endpoint: string;
  created: number;
  expires: number;
  quotedUSD: number;
  actualUSD?: number;
  runId?: string;
  http?: number;
  state:
    | "review"
    | "revoked"
    | "sending"
    | "changed"
    | "pending"
    | "unknown"
    | "done"
    | "failed";
};
type Saved = Receipt & { digest: string; quote: Quote; asJobs: boolean };
export type Watch = Search &
  Result & {
    job: string;
    next: number;
    until: number;
    active: boolean;
    last?: number;
  };
export type Reply = {
  configured?: boolean;
  cap?: number;
  tools?: Tool[];
  quote?: Quote;
  receipt?: Receipt;
  history?: Receipt[];
  watch?: Watch;
  result?: Result;
  workerOnline?: boolean;
};
type Config = {
  catalog?: boolean;
  reserve?: (op: string, amount: number) => Promise<void>;
  key: string;
  maxUSD: string;
  reads: string;
};
export function acceptsLocal(headers: Headers) {
  const host = headers.get("host");
  return (
    !!host &&
    /^(127\.0\.0\.1|localhost)(:\d{1,5})?$/.test(host) &&
    headers.get("origin") === "http://" + host
  );
}
export function nextWeekday(now: number) {
  const date = new Date(now);
  date.setUTCHours(3, 30, 0, 0);
  while (+date <= now || date.getUTCDay() === 0 || date.getUTCDay() === 6)
    date.setUTCDate(date.getUTCDate() + 1);
  return +date;
}
function fail(message: string): never {
  throw new ServiceError(message);
}
function fingerprint(v: unknown): string {
  return createHash("sha256")
    .update(
      JSON.stringify(v, (_k, val) =>
        val && typeof val === "object" && !Array.isArray(val)
          ? Object.fromEntries(
              Object.entries(val).sort(([a], [b]) =>
                a < b ? -1 : a > b ? 1 : 0,
              ),
            )
          : val,
      ),
    )
    .digest("hex");
}
function validate(schema: Data | null, values: Data) {
  if (
    !schema ||
    !schema.properties ||
    Object.keys(values).some((k) => !Object.hasOwn(data(schema.properties), k))
  )
    fail("Only inspected fields are accepted.");
  const encoded = JSON.stringify(schema);
  if (
    encoded.length > 50000 ||
    /"(?:\$ref|pattern|patternProperties|__proto__|constructor|prototype)"\s*:/.test(
      encoded,
    )
  )
    fail("This schema requires advanced validation. Execution blocked.");
  try {
    const ajv = addFormats(
      new Ajv({
        strict: false,
        strictNumbers: true,
        ownProperties: true,
        validateFormats: true,
      }),
    );
    const check = ajv.compile({ ...schema, type: "object" });
    if (!check(values)) fail("Review input. " + ajv.errorsText(check.errors));
  } catch (e) {
    if (e instanceof ServiceError) throw e;
    fail("Unable to validate the inspected schema.");
  }
}
function receipt(saved: Saved, withRows = true): Receipt {
  const {
    op,
    provider,
    endpoint,
    created,
    expires,
    quotedUSD,
    actualUSD,
    runId,
    http,
    state,
    message,
    rows,
  } = saved;
  return {
    op,
    provider,
    endpoint,
    created,
    expires,
    quotedUSD,
    actualUSD,
    runId,
    http,
    state,
    message,
    rows: withRows ? rows : [],
  };
}
function charge(body: Data) {
  const actual = data(data(body.billing).actualCost);
  const cost = Object.keys(actual).length ? actual : data(body.cost);
  if (
    cost.currency !== "USD" ||
    typeof cost.value !== "number" ||
    cost.value < 0
  )
    return;
  if (cost.unit === "MICRO_DOLLAR") return cost.value / 1e6;
  if (!cost.unit || cost.unit === "DOLLAR") return cost.value;
}
function fieldOrder(key: string) {
  if (/^(title|name|product|headline)$/i.test(key)) return 0;
  if (/^(channel|author|source|publisher|site_name|brand|category)$/i.test(key))
    return 1;
  if (/^(url|link|price|date|rating|views)$/i.test(key)) return 2;
  return 3;
}
function toRows(
  value: unknown,
  job: boolean,
  source: string,
  now: number,
): Row[] {
  if (value == null || value === "") fail("Missing output");
  let output = value;
  for (let depth = 0; depth < 4 && !Array.isArray(output); depth++) {
    const d = data(output);
    if (d.error || d.success === false) fail("Provider returned an error");
    const nested =
      d.jobs ??
      d.jobs_results ??
      d.videos ??
      d.products ??
      d.organic_results ??
      d.items ??
      d.results ??
      d.data;
    if (!nested) break;
    output = nested;
  }
  const values = Array.isArray(output) ? output : [output];
  if (job) {
    const jobs = asJobs(values, source, now);
    if (values.length && !jobs.length) fail("Missing job fields");
    return jobs.slice(0, 100);
  }
  const rows = values
    .slice(0, 100)
    .map((v) => {
      if (v === null) return {};
      if (typeof v !== "object") return { Value: String(v).slice(0, 2048) };
      return Object.fromEntries(
        Object.entries(v)
          .filter(
            ([key]) =>
              !/^(__proto__|constructor|prototype|token|password|authorization|api_?key)$/i.test(
                key,
              ),
          )
          .sort(([a], [b]) => fieldOrder(a) - fieldOrder(b))
          .slice(0, 30)
          .map(([key, item]) => [
            key,
            item == null
              ? ""
              : typeof item === "string"
                ? text(item)
                : /^(channel|author|brand|company|publisher|source)$/i.test(
                      key,
                    ) && typeof data(item).name === "string"
                  ? text(data(item).name)
                  : JSON.stringify(item).slice(0, 2048),
          ]),
      );
    })
    .filter((r) => Object.keys(r).length);
  if (values.length && !rows.length) fail("Invalid output");
  return rows;
}
function outcome(s: Saved, body: Data, status: number, now: number): Saved {
  const runId =
    typeof body.runId === "string" && /^[\w-]{1,128}$/.test(body.runId)
      ? body.runId
      : undefined;
  if (
    !runId ||
    (s.runId && s.runId !== runId) ||
    s.provider !== body.provider ||
    s.endpoint !== body.endpoint
  )
    fail("Run identity unavailable");
  if (body.input && fingerprint(body.input) !== s.digest)
    fail("Run input mismatch");
  const updated = { ...s, runId, actualUSD: charge(body) };
  if (body.status === "RUNNING" || body.status === "READY") {
    return {
      ...updated,
      state: "pending",
      message: "Awaiting provider response.",
    };
  }
  if (status === 202) fail("Unexpected status");
  if (body.status === "FAILED")
    return {
      ...updated,
      state: "failed",
      message: "Monid reported infrastructure failure.",
    };
  const http = data(body.providerResponse).httpStatus;
  if (
    body.status !== "COMPLETED" ||
    typeof http !== "number" ||
    !Number.isInteger(http)
  )
    return {
      ...updated,
      state: "unknown",
      message: "Missing lifecycle or provider HTTP status. Check again.",
    };
  if (http < 200 || http >= 300)
    return {
      ...updated,
      http,
      state: "failed",
      message:
        http === 404
          ? "No match or unavailable resource."
          : "Provider returned HTTP " + http,
    };
  try {
    const rows = toRows(body.output, s.asJobs, "Monid · " + s.provider, now);
    return {
      ...updated,
      http,
      state: "done",
      rows,
      message:
        rows.length +
        " rows available (up to 100)." +
        ((updated.actualUSD ?? 0) > s.quotedUSD
          ? " Reported cost exceeds quote."
          : ""),
    };
  } catch {
    return {
      ...updated,
      http,
      state: "failed",
      message: "Completed but no usable output. Check provider data.",
    };
  }
}

export function createServices(
  db: DatabaseSync,
  config: Config,
  fetcher: typeof fetch = fetch,
) {
  db.exec(
    "PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS ops (id TEXT PRIMARY KEY, owner TEXT NOT NULL, object TEXT NOT NULL, phase TEXT NOT NULL, saved TEXT NOT NULL, created INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS watches (owner TEXT, object TEXT, job TEXT UNIQUE, due INTEGER, saved TEXT, PRIMARY KEY(owner,object));",
  );
  db.exec(
    "CREATE TABLE IF NOT EXISTS heartbeat (id INTEGER PRIMARY KEY, time INTEGER NOT NULL)",
  );
  const cap = /^(0|[1-9]\d{0,5})(\.\d{1,6})?$/.test(config.maxUSD)
    ? Number(config.maxUSD)
    : 0;
  const reads = new Set(config.reads.split(",").map((x) => x.trim()));
  async function monid(path: string, body?: unknown, operation?: string) {
    if (!config.key) fail("Monid needs a server API key.");
    return read("https://api.monid.ai/v1/" + path, fetcher, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + config.key,
        ...(operation ? { "Idempotency-Key": operation } : {}),
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }
  async function inspectTool(
    { provider, endpoint }: Pick<Tool, "provider" | "endpoint">,
    scope?: ReadonlySet<string>,
  ): Promise<Quote> {
    const response = await monid("inspect", { provider, endpoint });
    const q = inspect.parse(response.body.data ?? response.body);
    if (provider === "litescrape" && endpoint === "/remoteok/jobs") {
      const params = data(data(q.inputSchema?.properties).queryParams);
      if (params.$schema === "https://json-schema.org/draft/2020-12/schema")
        delete params.$schema;
    }
    const catalogRead =
      config.catalog &&
      (collection(q) || scope?.has(provider + ":" + endpoint));
    if (catalogRead && q.inputSchema) {
      // Nested draft identifiers are incompatible with our local Ajv dialect.
      for (const group of Object.values(data(q.inputSchema.properties))) {
        const schema = data(group);
        if (schema.$schema === "https://json-schema.org/draft/2020-12/schema")
          delete schema.$schema;
      }
    }
    q.providerName ||= q.provider;
    if (q.provider !== provider || q.endpoint !== endpoint)
      fail("Provider changed during inspection.");
    const p = q.price;
    const block =
      !p ||
      p.type !== "PER_CALL" ||
      p.currency !== "USD" ||
      p.flatFee ||
      p.notes?.length
        ? "Only fixed USD fees are supported. Total cost cannot be verified."
        : p.amount > cap
          ? "Above the server limit of $" + cap + " per call."
          : !catalogRead && !reads.has(provider + ":" + endpoint)
            ? "This endpoint needs server approval as a read-only lookup."
            : !q.inputSchema?.properties
              ? "Missing usable input schema."
              : "";
    return { ...q, id: randomUUID(), block };
  }
  const persist = db.prepare("INSERT INTO ops VALUES (?,?,?,?,?,?)");
  function getWatch(owner: string, id: string) {
    const row = db
      .prepare("SELECT saved FROM watches WHERE owner=? AND object=?")
      .get(owner, id);
    return row ? (JSON.parse(String(row.saved)) as Watch) : undefined;
  }
  async function handle(
    owner: string,
    raw: unknown,
    now = Date.now(),
    stage: (label: string) => void = () => {},
    scope?: Set<string>,
  ): Promise<Reply> {
    uuid.parse(owner);
    const id = z
      .string()
      .regex(/^[\w:.-]{1,128}$/)
      .parse(data(raw).id);
    const req = request.parse(raw);
    if (req.action === "discover") stage("Searching the Monid catalogue");
    if (req.action === "inspect") stage("Checking provider inputs and price");
    if (req.action === "review") stage("Validating request and permissions");
    if (req.action === "check") stage("Checking provider run status");
    if (req.action === "list") {
      const history = db
        .prepare(
          "SELECT saved FROM ops WHERE owner=? AND object=? AND phase!='quote' ORDER BY created DESC,rowid DESC LIMIT 20",
        )
        .all(owner, id)
        .map((row) => receipt(JSON.parse(String(row.saved)), false));
      const heartbeat = Number(
        db.prepare("SELECT time FROM heartbeat WHERE id=1").get()?.time,
      );
      return {
        configured: !!config.key,
        cap,
        history,
        watch: getWatch(owner, id),
        workerOnline: now - heartbeat < 100000,
      };
    }
    if (req.action === "jobs")
      return { result: await searchJobs(req, now, fetcher, stage) };
    if (req.action === "research")
      return { result: await research(req.query, now, fetcher, stage) };
    if (req.action === "schedule") {
      const { query, limit, window, days } = req;
      const watch: Watch = {
        job: randomUUID(),
        query,
        limit,
        window,
        next: nextWeekday(now),
        until: now + days * 86400000,
        active: true,
        rows: [],
        message: "Waiting for the first check.",
      };
      if (watch.next > watch.until)
        fail("No weekday check within this period.");
      if (
        !db
          .prepare(
            "INSERT INTO watches VALUES(?,?,?,?,?) ON CONFLICT(owner,object) DO UPDATE SET job=excluded.job,due=excluded.due,saved=excluded.saved WHERE watches.due IS NULL",
          )
          .run(owner, id, watch.job, watch.next, JSON.stringify(watch)).changes
      )
        fail("Stop the current monitor first.");
      return { watch: getWatch(owner, id) };
    }
    if (req.action === "stop") {
      const watch = getWatch(owner, id);
      if (!watch || watch.job !== req.job) fail("Monitor unavailable.");
      watch.active = false;
      db.prepare("UPDATE watches SET due=NULL,saved=? WHERE job=?").run(
        JSON.stringify(watch),
        req.job,
      );
      return { watch };
    }
    if (req.action === "discover") {
      if (scope && config.catalog) {
        scope.clear();
        const { body } = await monid("discover/endpoints", {
          q: req.query,
          limit: 6,
          readonly: true,
        });
        const items = body.items ?? data(body.data).items;
        if (!Array.isArray(items))
          fail("Monid did not return read-only candidates.");
        const tools = discoverTools({
          results: items
            .filter((card) => {
              const t = data(card);
              return (
                data(t.metrics).status !== "outage" &&
                !/upload|delete|publish|purchase|dispatch|webhook|contacts?|personal|people|private|e-?mail|phone|profile|credentials?|wallet|account|enrich|password|identity|messages?|background.check|banking|\b(?:sms|leads|kyc)\b/i.test(
                  [t.endpoint, t.displayName, t.categories].join(" "),
                )
              );
            })
            .map((card) => ({
              ...card,
              providerName: card.providerDisplayName,
              description: card.displayDescription,
            })),
        });
        for (const tool of tools) {
          scope.add(tool.provider + ":" + tool.endpoint);
          tool.discoveredRead = true;
        }
        return { tools };
      }
      const { body } = await monid("discover", { query: req.query, limit: 6 });
      return { tools: discoverTools(body) };
    }
    if (req.action === "inspect") {
      const quote = await inspectTool(req, scope);
      db.prepare("DELETE FROM ops WHERE phase='quote' AND created<?").run(
        now - 600000,
      );
      persist.run(quote.id, owner, id, "quote", JSON.stringify(quote), now);
      return { quote };
    }
    const op = req.action === "review" ? req.quote : req.op;
    const row = db
      .prepare("SELECT * FROM ops WHERE id=? AND owner=? AND object=?")
      .get(op, owner, id);
    if (!row) fail("Operation unavailable for this object.");
    if (req.action === "review") {
      if (row.phase !== "quote" || Number(row.created) + 600000 <= now)
        fail("Quote expired. Inspect again.");
      const quote: Quote = JSON.parse(String(row.saved));
      if (quote.block || !quote.price) fail(quote.block || "Unknown price.");
      if (
        config.catalog &&
        (collection(quote) || scope?.has(quote.provider + ":" + quote.endpoint))
      ) {
        const [group] = Object.values(req.input);
        const [term] = Object.values(data(group));
        if (
          typeof term !== "string" ||
          term.length > 140 ||
          !term.trim() ||
          fingerprint(searchInput(quote, term) ?? {}) !== fingerprint(req.input)
        )
          fail("Enter only a short public search term for this tool.");
      }
      validate(quote.inputSchema, req.input);
      const s: Saved = {
        op,
        provider: quote.provider,
        endpoint: quote.endpoint,
        quote,
        created: now,
        expires: Number(row.created) + 600000,
        quotedUSD: quote.price.amount,
        digest: fingerprint(req.input),
        asJobs: !!req.asJobs,
        state: "review",
        message: "Awaiting approval.",
        rows: [],
      };
      const claim = db.prepare(
        "UPDATE ops SET phase='review', saved=? WHERE id=? AND phase='quote' AND NOT EXISTS (SELECT 1 FROM ops WHERE owner=? AND object=? AND (phase IN ('sending','unknown','pending') OR (phase='review' AND json_extract(saved,'$.expires')>?)) AND json_extract(saved,'$.provider')=? AND json_extract(saved,'$.endpoint')=? AND json_extract(saved,'$.digest')=?)",
      );
      if (
        !claim.run(
          JSON.stringify(s),
          op,
          owner,
          id,
          now,
          s.provider,
          s.endpoint,
          s.digest,
        ).changes
      )
        fail(
          "An identical request is unresolved. Check receipts before a new review.",
        );
      return { receipt: receipt(s) };
    }
    if (row.phase === "quote") fail("Review the exact request first.");
    const s: Saved = JSON.parse(String(row.saved));
    function save(result: Saved, expected = s.state) {
      const changed = db
        .prepare("UPDATE ops SET phase=?,saved=? WHERE id=? AND phase=?")
        .run(result.state, JSON.stringify(result), op, expected);
      if (!changed.changes) fail("Operation changed. Refresh its receipt.");
      return { receipt: receipt(result) };
    }
    if (req.action === "open") return { receipt: receipt(s) };
    if (req.action === "revoke") {
      if (s.state !== "review")
        fail("This operation is no longer awaiting permission.");
      return save({ ...s, state: "revoked", message: "Approval withdrawn." });
    }
    if (req.action === "run") {
      if (s.state === "revoked") fail("Permission revoked.");
      if (s.state !== "review") return { receipt: receipt(s) };
      if (
        now >= s.expires ||
        req.approveUSD !== s.quotedUSD ||
        fingerprint(req.input) !== s.digest
      )
        fail("Approval expired or request changed.");
      validate(s.quote.inputSchema, req.input);
      stage("Rechecking price and schema");
      const fresh = await inspectTool(s, scope);
      if (
        fresh.block ||
        fingerprint({ ...fresh, id: op }) !== fingerprint(s.quote)
      ) {
        return save({
          ...s,
          state: "changed",
          message:
            "Review changed terms. $" +
            s.quotedUSD +
            " → $" +
            (fresh.price?.amount ?? "unknown") +
            ". " +
            (fingerprint(s.quote.inputSchema) !== fingerprint(fresh.inputSchema)
              ? "Input schema changed. "
              : "") +
            fresh.block,
        });
      }
      const sending: Saved = {
        ...s,
        created: now,
        state: "sending",
        message: "Sending once. Check status if interrupted.",
      };
      const sent = db
        .prepare(
          "UPDATE ops SET phase='sending', saved=? WHERE id=? AND phase='review'",
        )
        .run(JSON.stringify(sending), op);
      if (!sent.changes) return handle(owner, { id, action: "open", op }, now);
      if (s.quotedUSD > 0 && config.reserve) {
        stage("Reserving shared credits");
        try {
          await config.reserve(op, s.quotedUSD);
        } catch {
          return save(
            {
              ...sending,
              state: "failed",
              message: "Shared credit unavailable. No provider call was made.",
            },
            "sending",
          );
        }
      }
      let result: Saved;
      try {
        stage("Waiting for Monid");
        const { body, status } = await monid(
          "run",
          {
            provider: s.provider,
            endpoint: s.endpoint,
            input: req.input,
          },
          op,
        );
        stage("Verifying provider response");
        result = outcome(sending, body, status, now);
      } catch (e) {
        const denied =
          e instanceof ServiceError &&
          /^HTTP (400|401|402|403|404|429)$/.test(e.message);
        result = {
          ...sending,
          state: denied ? "failed" : "unknown",
          message: denied
            ? "Monid rejected the request. " + e.message
            : "Outcome unknown. Check history before retrying.",
        };
      }
      return save(result, "sending");
    }
    if (!["pending", "unknown", "sending"].includes(s.state))
      return { receipt: receipt(s) };
    if (s.state === "sending" && now - s.created < 30000)
      return { receipt: receipt(s) };
    let runId = s.runId;
    if (!runId) {
      const { body } = await monid("runs?limit=20");
      const matches = z
        .array(input)
        .parse(body.items)
        .filter(
          (d) =>
            d.provider === s.provider &&
            d.endpoint === s.endpoint &&
            Math.abs(Date.parse(String(d.createdAt)) - s.created) < 60000,
        );
      if (matches.length !== 1)
        return save({
          ...s,
          state: "unknown",
          message: "No unique match in recent runs. Check the Monid dashboard.",
        });
      runId = z
        .string()
        .regex(/^[\w-]{1,128}$/)
        .parse(matches[0].runId);
    }
    const { body, status } = await monid("runs/" + runId);
    if (!s.runId && (!body.input || fingerprint(body.input) !== s.digest))
      return save({
        ...s,
        state: "unknown",
        message: "Recent run input differs. No replay.",
      });
    return save(outcome({ ...s, runId }, body, status, now));
  }

  async function tick(now = Date.now()) {
    db.prepare("INSERT OR REPLACE INTO heartbeat VALUES(1,?)").run(now);
    for (const row of db
      .prepare("SELECT * FROM watches WHERE due<=?")
      .all(now)) {
      const w = JSON.parse(String(row.saved)) as Watch;
      const lease = now + 120000;
      if (
        !db
          .prepare("UPDATE watches SET due=? WHERE job=? AND due=?")
          .run(lease, w.job, row.due!).changes
      )
        continue;
      if (now <= w.until) {
        try {
          const { rows, message } = await searchJobs(w, now, fetcher);
          const known = new Set(w.rows.map(keyForJob));
          const added = rows.filter((r) => !known.has(keyForJob(r)));
          w.rows = [...added, ...w.rows].slice(0, 300);
          w.message = added.length + " new · " + message;
        } catch {
          w.message = "Check failed. Previous results retained.";
        }
        w.last = now;
      }
      w.next = nextWeekday(now);
      w.active = w.next <= w.until;
      db.prepare("UPDATE watches SET due=?,saved=? WHERE job=? AND due=?").run(
        w.active ? w.next : null,
        JSON.stringify(w),
        w.job,
        lease,
      );
    }
  }
  return { handle, tick };
}

export function localServices() {
  mkdirSync(".data", { recursive: true });
  const db = new DatabaseSync(
    process.env.OMNI_SERVICES_DB || ".data/services.db",
  );
  return createServices(db, {
    key: process.env.MONID_API_KEY ?? "",
    maxUSD: process.env.MONID_MAX_USD ?? "0",
    reads: process.env.MONID_READ_ENDPOINTS ?? "",
  });
}
