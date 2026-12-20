import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { POST } from "../app/api/room/route";
import {
  parseCaptions,
  exportCaptions,
  youtubeId,
  sampleTrack,
} from "../lib/roomMedia";

process.env.OMNI_ROOM_DB = ":memory:";
async function fixture() {
  const id = randomUUID(),
    host = randomUUID(),
    client = randomUUID();
  const call = async (
    action: string,
    data: object = {},
    token = host,
    status = 200,
  ) => {
    const response = await POST(
      new Request("http://localhost/api/room", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id,
          token,
          client,
          event: randomUUID(),
          action,
          ...data,
        }),
      }),
    );
    const view = await response.json();
    assert.equal(response.status, status, JSON.stringify(view));
    return view;
  };
  const start = await call("open");
  const { guest } = await call("grant", { scope: "guest" });
  const { remote } = await call("grant", { scope: "remote" });
  return { start, call, host, guest, remote };
}

test("a guest cannot read private messages, mint a remote, approve songs or take ownership", async () => {
  const { call, guest, remote } = await fixture();
  await call(
    "request",
    { title: "Unreleased", message: "private-name" },
    guest,
  );
  const host = await call("read");
  assert.equal(host.requests[0].message, "private-name");
  for (const token of [guest, remote]) {
    const publicView = await call("read", {}, token);
    assert.doesNotMatch(
      JSON.stringify(publicView),
      /private-name|Unreleased|requests|queue/,
    );
    await call(
      "approve",
      { request: host.requests[0].id, track: host.tracks[0].id },
      token,
      403,
    );
    await call("grant", { scope: "remote" }, token, 403);
    await call("open", {}, token, 403);
  }
  await call("read", {}, randomUUID(), 403);
  await call("read", { role: "host" }, guest, 400);
  await call("read", { id: randomUUID() }, guest, 403);
  await call("revoke", { scope: "guest" });
  await call("read", {}, guest, 403);
});

test("a published server cooldown takes effect on existing guests and preserves submissions", async () => {
  const { call, guest } = await fixture();
  const req = { title: "Arrival", message: "", event: randomUUID() };
  await call("request", req, guest);
  await call("request", req, guest, 409);
  await call("rule", { cooldown: 30 });
  const view = await call("read", {}, guest);
  assert.ok(view.wait > 0 && view.wait <= 30);
  await call("request", { ...req, event: randomUUID() }, guest, 429);
  assert.equal((await call("read")).requests.length, 1);
  await call(
    "request",
    { ...req, event: randomUUID(), client: randomUUID() },
    guest,
  );
});

test("approval requires an existing track and enqueues exactly once on retry", async () => {
  const { call, guest, start } = await fixture();
  await call("request", { title: "live remix", message: "" }, guest);
  const request = (await call("read")).requests[0].id;
  await call("approve", { request, track: "missing" }, undefined, 400);
  const args = { request, track: start.tracks[2].id, event: randomUUID() };
  await call("approve", args);
  await call("approve", args, undefined, 409);
  await call("approve", { ...args, event: randomUUID() }, undefined, 409);
  const view = await call("read");
  assert.deepEqual(view.queue, [args.track]);
  assert.equal(
    (await call("next", { revision: view.revision })).active,
    args.track,
  );
});

test("remote Next commits only on host acknowledgement and rejects stale or replayed commands", async () => {
  const { call, guest, remote, start } = await fixture();
  const args = { revision: start.revision, event: randomUUID() };
  await call("next", args, remote, 409);
  const pulse = { playing: true, bands: [50, 80], revision: start.revision };
  await call("pulse", pulse);
  await call("next", args, guest, 403);
  const pending = await call("next", args, remote);
  assert.equal(pending.title, start.tracks[0].title);
  await call("next", args, remote, 409);
  const result = await call("pulse", pulse);
  assert.equal(result.active, start.tracks[1].id);
  assert.equal((await call("pulse", pulse)).active, result.active);
  await call("next", { ...args, event: randomUUID() }, remote, 409);
  await call(
    "next",
    { revision: result.revision, event: args.event },
    remote,
    409,
  );
  await call("next", { revision: result.revision }, remote);
  await call("revoke", { scope: "remote" });
  assert.equal(
    (await call("pulse", { ...pulse, revision: result.revision })).active,
    result.active,
  );
  await call("read", {}, remote, 403);
  await call("next", { revision: result.revision }, remote, 403);
});

test("changing active host prevents a skip on reconnect", async () => {
  const { call, remote, start } = await fixture();
  const pulse = { playing: false, bands: [], revision: start.revision };
  await call("pulse", pulse);
  await call("next", { revision: start.revision }, remote);
  assert.equal(
    (await call("pulse", { ...pulse, client: randomUUID() })).active,
    start.active,
  );
});

test("caption timing survives SRT to WebVTT roundtrip and invalid cues fail", () => {
  const cues = parseCaptions(
    "1\r\n00:00:01,100 --> 00:00:03,200\r\n€50\r\nper ticket\r\n",
  );
  assert.deepEqual(cues, [{ start: 1.1, end: 3.2, text: "€50\nper ticket" }]);
  assert.deepEqual(parseCaptions(exportCaptions(cues, "vtt")), cues);
  assert.deepEqual(parseCaptions(exportCaptions(cues, "srt")), cues);
  assert.throws(() => parseCaptions("00:00:04.000 --> 00:00:02.000\nx"));
  assert.throws(() => parseCaptions("untimed"));
});
test("only canonical YouTube IDs become embeds", () => {
  assert.equal(youtubeId("https://youtu.be/M7lc1UVf-VE?t=60"), "M7lc1UVf-VE");
  assert.equal(
    youtubeId("https://youtube.com/watch?v=M7lc1UVf-VE"),
    "M7lc1UVf-VE",
  );
  assert.equal(youtubeId("https://youtube.com.evil/watch?v=M7lc1UVf-VE"), null);
  assert.equal(youtubeId("javascript:alert(1)"), null);
});
test("the original sample is non-silent PCM audio", async () => {
  const bytes = await sampleTrack(0).arrayBuffer();
  assert.equal(Buffer.from(bytes, 0, 4).toString(), "RIFF");
  assert.ok(new Int16Array(bytes, 44).some((n) => n > 1000));
});
test("detached canvas remotes never receive a host response to Next", async () => {
  const { call, start } = await fixture();
  const pulse = { playing: true, bands: [8], revision: start.revision };
  await call("pulse", pulse);
  const result = await call("detachedNext", { revision: start.revision });
  assert.equal(result.role, "remote");
  assert.equal(result.pending, true);
  assert.doesNotMatch(JSON.stringify(result), /guest|tracks|queue|requests/);
  assert.equal((await call("pulse", pulse)).active, start.tracks[1].id);
});
