import { test } from "node:test";
import assert from "node:assert/strict";
import { guestRequest } from "../lib/guestQuota";
import * as program from "../lib/program";

const url = "https://demo.example.org";
const request = (origin = url) =>
  new Request(url + "/api/generate", {
    method: "POST",
    headers: { host: "demo.example.org", "x-omni-guest": "1", origin },
  });

test("free workspaces do not depend on stored credentials or call Supabase", async (t) => {
  const prior = { ...process.env };
  t.after(() => {
    process.env = prior;
  });
  Object.assign(process.env, {
    RENDER: "true",
    OMNI_ORIGIN: url,
    OMNI_GUEST_EMAIL: "old@example.org",
    OMNI_GUEST_PASSWORD: "unused",
    OMNI_OWNER_ID: "owner",
    NEXT_PUBLIC_SUPABASE_URL: "https://auth.example.org",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "fixture",
  });
  const auth = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 400 }),
  );
  assert.equal(await guestRequest(request()), true);
  delete process.env.OMNI_GUEST_EMAIL;
  delete process.env.OMNI_GUEST_PASSWORD;
  assert.equal(await guestRequest(request()), true);
  assert.equal(auth.mock.callCount(), 0);
});
test("free access rejects foreign origins, missing markers and mixed owner sessions", async (t) => {
  const prior = { ...process.env };
  t.after(() => {
    process.env = prior;
  });
  process.env.OMNI_ORIGIN = url;
  assert.equal(
    await guestRequest(request("https://outside.example.org")),
    false,
  );
  for (const [name, value] of [
    ["authorization", "Bearer example"],
    ["host", "other.example.org"],
    ["x-omni-guest", ""],
  ]) {
    const r = request();
    r.headers.set(name, value);
    assert.equal(await guestRequest(r), false);
  }
});
test("only the owner receives owner access and the configured confirmed email can open free mode", async (t) => {
  const prior = { ...process.env };
  t.after(() => {
    process.env = prior;
  });
  Object.assign(process.env, {
    RENDER: "true",
    OMNI_ORIGIN: url,
    OMNI_OWNER_ID: "owner",
    OMNI_GUEST_EMAIL: "free@example.org",
    NEXT_PUBLIC_SUPABASE_URL: "https://auth.example.org",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "fixture",
  });
  const { accountRole, authorize } = await import("../lib/access");
  const r = request();
  r.headers.delete("x-omni-guest");
  r.headers.set("authorization", "Bearer example");
  const user = {
    id: "visitor",
    email: "Free@example.org",
    email_confirmed_at: "confirmed",
  };
  t.mock.method(globalThis, "fetch", async () => Response.json(user));
  assert.equal(await accountRole(r), "free");
  assert.equal(await authorize(r), false);
  user.email_confirmed_at = "";
  assert.equal(await accountRole(r), null);
  user.email = "other@example.org";
  user.email_confirmed_at = "confirmed";
  assert.equal(await accountRole(r), null);
  user.id = "owner";
  assert.equal(await authorize(r), true);
});
const code =
  'root = Sheet([area,topic,search])\narea = Field("Area","text",false,"")\ntopic = Field("Subject","text",false,"")\nsearch = Lookup("Reading","papers","{topic} in {area}")';
test("a composed public query requires every declared input and preserves literal data", () => {
  assert.equal(program.readProgram(code).length, 3);
  assert.equal(
    program.publicQuery("{topic} in {area}", { topic: "ocean currents" }),
    "",
  );
  assert.equal(
    program.publicQuery("{topic} in {area}", {
      topic: " {area} ",
      area: "Bali",
    }),
    "{area} in Bali",
  );
  assert.equal(program.publicQuery("fixed", {}), undefined);
  for (const invalid of [
    "{topic} {missing}",
    "{topic} {area",
    "{topic} {{area}}",
    "{topic} {constructor}",
  ])
    assert.throws(() =>
      program.readProgram(code.replace("{topic} in {area}", invalid)),
    );
});
test("restoring an old layout disables only sensitive searches", () => {
  const one = code.replace("{topic} in {area}", "{area}");
  assert.equal(
    program.readProgram(one.replace("Area", "Phone model"))[2].type,
    "Lookup",
  );
  for (const layout of [
    one.replace("Area", "Verification code"),
    one.replace("Area", "Password"),
    one.replace(
      'Field("Area","text",false,"")',
      'Field("Area","text",false,"","","CodeSlots")',
    ),
  ]) {
    assert.deepEqual(
      program.readProgram(layout).map((b) => b.type),
      ["Field", "Field", "TextBlock"],
    );
    assert.throws(() => program.mergeProgram("", layout, 0, 0));
  }
});

test("public bindings exclude private labels even if generated as text", () => {
  const one = code.replace("{topic} in {area}", "{area}");
  for (const label of [
    "API key",
    "Password",
    "Session token",
    "Credit card",
    "Email address",
  ])
    assert.throws(
      () => program.mergeProgram("", one.replace("Area", label), 0, 0),
      label,
    );
});
