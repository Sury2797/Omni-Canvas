import { DatabaseSync } from "node:sqlite";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { z } from "zod";
import type { SongRequest, Track, Scope } from "../../../lib/room";

export const runtime = "nodejs";
const hosted =
  !!process.env.RENDER || process.env.NEXT_PUBLIC_OMNI_HOSTED === "yes";
let database: DatabaseSync | undefined;
function storage() {
  if (database) return database;
  mkdirSync(".data", { recursive: true });
  const db = new DatabaseSync(
    hosted ? ":memory:" : process.env.OMNI_ROOM_DB || ".data/room.sqlite",
  );
  db.exec(`PRAGMA busy_timeout=3000;
 PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, state TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS room_events(room TEXT,event TEXT,action TEXT,time INTEGER, PRIMARY KEY(room,event));`);
  if (hosted)
    db.exec(
      "CREATE TABLE active_rooms(id TEXT PRIMARY KEY, touched INTEGER NOT NULL)",
    );
  return (database = db);
}

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const title = z.string().trim().min(1).max(160);
const base = z.strictObject({
  id,
  token: z.string().regex(/^[\w-]{32,100}$/),
  client: id,
  event: id,
});
const revision = z.int().nonnegative();
const schema = z.discriminatedUnion("action", [
  base.extend({ action: z.enum(["open", "read", "detached"]) }),
  base.extend({
    action: z.enum(["grant", "revoke"]),
    scope: z.enum(["guest", "remote", "audience"]),
  }),
  base.extend({
    action: z.literal("rule"),
    cooldown: z.int().min(0).max(3600),
  }),
  base.extend({
    action: z.literal("pulse"),
    revision,
    playing: z.boolean(),
    bands: z.array(z.int().min(0).max(255)).max(64),
  }),
  base.extend({
    action: z.literal("request"),
    title,
    message: z.string().trim().max(500),
  }),
  base.extend({ action: z.literal("approve"), request: id, track: id }),
  base.extend({ action: z.literal("decline"), request: id }),
  base.extend({
    action: z.literal("add"),
    tracks: z
      .array(
        z.strictObject({
          id: z.uuid(),
          title,
          youtube: z
            .string()
            .regex(/^[\w-]{11}$/)
            .optional(),
          video: z.boolean().optional(),
        }),
      )
      .min(1)
      .max(50),
  }),
  base.extend({
    action: z.enum(["next", "previous", "detachedNext"]),
    revision,
  }),
  base.extend({ action: z.literal("select"), revision, track: id }),
  base.extend({
    action: z.literal("move"),
    track: id,
    direction: z.literal(1).or(z.literal(-1)),
  }),
]);
type Room = {
  owner: string;
  grants: Partial<Record<Scope, string>>;
  tracks: Track[];
  active: string;
  revision: number;
  version: number;
  queue: string[];
  requests: SongRequest[];
  cooldown: number;
  pulse?: { time: number; client: string; playing: boolean; bands: number[] };
  pendingUntil?: number;
};
function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
function initial(token: string): Room {
  const tracks = ["Crossing Glass", "Tidal Stair", "Low Skylight"].map(
    (title, sample) => ({ title, sample, id: "demo" + sample }),
  );
  return {
    owner: digest(token),
    grants: {},
    tracks,
    active: tracks[0].id,
    revision: 0,
    version: 0,
    queue: [],
    requests: [],
    cooldown: 0,
  };
}
function response(payload: object, status = 200) {
  return Response.json(payload, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
function fail(error: string, status = 400) {
  return response({ error }, status);
}

function execute(db: DatabaseSync, cmd: z.infer<typeof schema>) {
  const { token, id, action, client, event } = cmd;
  const now = Date.now();
  if (hosted && action === "open") {
    db.prepare("DELETE FROM active_rooms WHERE touched < ?").run(
      now - 6 * 60 * 60 * 1000,
    );
    db.exec(
      "DELETE FROM rooms WHERE id NOT IN (SELECT id FROM active_rooms); DELETE FROM room_events WHERE room NOT IN (SELECT id FROM active_rooms)",
    );
    if (
      db
        .prepare(
          "SELECT 1 WHERE (SELECT COUNT(*) FROM rooms)>=128 AND NOT EXISTS(SELECT 1 FROM rooms WHERE id=?)",
        )
        .get(id)
    )
      return fail("All rooms are busy. Try again later.", 429);
  }
  const row = db.prepare("SELECT state FROM rooms WHERE id=?").get(id);
  const denied = () => fail("This link is invalid or has been revoked.", 403);
  if (!row && action !== "open") return denied();
  const room: Room = row ? JSON.parse(String(row.state)) : initial(token);
  const role =
    room.owner === digest(token)
      ? "host"
      : (Object.keys(room.grants) as Scope[]).find(
          (k) => room.grants[k] === token,
        );
  if (!role) return denied();
  if (hosted && role === "host")
    db.prepare("INSERT OR REPLACE INTO active_rooms VALUES(?,?)").run(id, now);
  if (
    role !== "host" &&
    action !== "read" &&
    !(role === "guest" && action === "request") &&
    !(role === "remote" && action === "next")
  )
    return denied();
  const online = () => !!room.pulse && now - room.pulse.time < 4000;
  const pending = () => (room.pendingUntil ?? 0) > now && online();
  const wait = () => {
    const last = room.requests.find((r) => r.client === client);
    return last
      ? Math.max(0, Math.ceil((last.time + room.cooldown * 1000 - now) / 1000))
      : 0;
  };
  const persist = !row || !["open", "read", "detached"].includes(action);
  const tracked = persist && action !== "pulse";
  if (
    hosted &&
    tracked &&
    db
      .prepare("SELECT 1 FROM room_events WHERE room=? LIMIT 1 OFFSET 1999")
      .get(id)
  )
    return fail("Room event limit reached. Start a new room.", 429);
  const conflict = () =>
    fail("Already handled or out of date. Check the current room.", 409);
  if (
    tracked &&
    db
      .prepare("SELECT 1 FROM room_events WHERE room=? AND event=?")
      .get(id, event)
  )
    return conflict();
  const { tracks, requests } = room;
  function change(track: string) {
    room.active = track;
    room.revision++;
    room.pendingUntil = 0;
    if (room.pulse) {
      room.pulse.bands = [];
      room.pulse.playing = false;
    }
  }
  function advance(step = 1) {
    const index = tracks.findIndex((t) => t.id === room.active);
    change(
      (step === 1 && room.queue.shift()) ||
        tracks[(index + step + tracks.length) % tracks.length].id,
    );
  }
  switch (cmd.action) {
    case "grant":
    case "revoke":
      if (cmd.action === "grant")
        room.grants[cmd.scope] = randomBytes(32).toString("base64url");
      else delete room.grants[cmd.scope];
      if (cmd.scope === "remote") room.pendingUntil = 0;
      break;
    case "request":
      if (wait())
        return fail("Please wait before requesting another song.", 429);
      if (requests.length >= 1000)
        return fail("The request inbox is full.", 429);
      requests.unshift({
        id: randomUUID(),
        client,
        time: now,
        title: cmd.title,
        message: cmd.message,
        status: "waiting",
      });
      break;
    case "decline":
    case "approve": {
      const req = requests.find((r) => r.id === cmd.request);
      if (!req || req.status !== "waiting") return conflict();
      if (cmd.action === "approve") {
        if (!tracks.some((t) => t.id === cmd.track))
          return fail("Choose a track in this library.");
        req.status = "approved";
        room.queue.push(cmd.track);
      } else req.status = "declined";
      break;
    }
    case "rule":
      room.cooldown = cmd.cooldown;
      break;
    case "pulse": {
      const ack =
        pending() &&
        room.pulse?.client === client &&
        cmd.revision === room.revision;
      room.pendingUntil = 0;
      if (cmd.revision === room.revision)
        room.pulse = {
          time: now,
          client,
          playing: cmd.playing,
          bands: cmd.bands,
        };
      if (ack) advance();
      break;
    }
    case "select":
    case "next":
    case "detachedNext":
    case "previous":
      if (room.revision !== cmd.revision) return conflict();
      if (role === "remote" || action === "detachedNext") {
        if (!online()) return fail("The host is offline.", 409);
        if (pending()) return conflict();
        room.pendingUntil = now + 3000;
      } else if (cmd.action === "select") {
        if (!tracks.some((t) => t.id === cmd.track))
          return fail("Track unavailable.");
        change(cmd.track);
      } else advance(cmd.action === "previous" ? -1 : 1);
      break;
    case "add":
      if (
        tracks.length + cmd.tracks.length > 150 ||
        new Set([...tracks, ...cmd.tracks].map((t) => t.id)).size !==
          tracks.length + cmd.tracks.length
      )
        return fail("Choose unique tracks, up to 150 per room.");
      tracks.push(...cmd.tracks);
      break;
    case "move": {
      const i = tracks.findIndex((t) => t.id === cmd.track),
        j = i + cmd.direction;
      if (i < 0 || !tracks[j]) return fail("Cannot move this track.");
      [tracks[i], tracks[j]] = [tracks[j], tracks[i]];
      break;
    }
  }
  if (persist) {
    room.version++;
    db.prepare("INSERT OR REPLACE INTO rooms(id,state) VALUES(?,?)").run(
      id,
      JSON.stringify(room),
    );
    if (tracked)
      db.prepare("INSERT INTO room_events VALUES(?,?,?,?)").run(
        id,
        event,
        action,
        now,
      );
  }
  const summary = {
    role,
    version: room.version,
    title: tracks.find((t) => t.id === room.active)?.title,
    playing: online() && room.pulse?.playing,
    online: online(),
    revision: room.revision,
    pending: pending(),
  };
  if (role === "remote" || action === "detached" || action === "detachedNext")
    return response({ ...summary, role: "remote" });
  const output = { ...summary, bands: online() ? room.pulse?.bands : [] };
  if (role === "audience") return response(output);
  const form = { ...output, cooldown: room.cooldown, wait: wait() };
  if (role === "guest")
    return response({
      ...form,
      tracks: tracks.map((t) => ({ title: t.title })),
    });
  return response({
    ...form,
    tracks,
    requests,
    queue: room.queue,
    active: room.active,
    ...room.grants,
  });
}
export async function POST(request: Request): Promise<Response> {
  if (
    request.headers.get("content-type")?.split(";")[0] !== "application/json" ||
    request.headers.get("sec-fetch-site") === "cross-site"
  )
    return fail("This request is not allowed.", 403);
  if (
    hosted &&
    (!request.headers.has("content-length") ||
      Number(request.headers.get("content-length")) > 80000)
  )
    return fail("Check room request size.", 413);
  if (hosted && request.headers.get("sec-fetch-site") !== "same-origin")
    return fail("Open the room from OmniCanvas.", 403);
  const body = await request.text();
  if (body.length > 20000) return fail("Request too large.", 413);
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return fail("Invalid request.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return fail("Check room details and try again.");
  try {
    const db = storage();
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = execute(db, parsed.data);
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  } catch {
    return fail("Cannot reach room storage. Try again.", 503);
  }
}
