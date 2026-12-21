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

test("guest access checks a separate identity only on the server", async (t) => {
  const config = {
    OMNI_ORIGIN: url,
    NEXT_PUBLIC_SUPABASE_URL: "https://auth.example.org",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-key",
    OMNI_OWNER_ID: "owner",
    OMNI_GUEST_EMAIL: "demo@example.org",
    OMNI_GUEST_PASSWORD: "fixture",
  };
  const previous = { ...process.env };
  t.after(() => {
    process.env = previous;
  });
  Object.assign(process.env, config);
  const login = t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      user: { id: "demo", email: config.OMNI_GUEST_EMAIL },
      access_token: "test",
      expires_in: 3600,
    }),
  );
  assert.equal(await guestRequest(request("https://other.example.org")), false);
  assert.equal(login.mock.callCount(), 0);
  const results = await Promise.all([
    guestRequest(request()),
    guestRequest(request()),
  ]);
  assert.deepEqual(results, [true, true]);
  assert.equal(login.mock.callCount(), 1);
  assert.equal(await guestRequest(request()), true);
  assert.equal(login.mock.callCount(), 1);
});

test("demo sign-in refuses incomplete configuration and owner accounts", async (t) => {
  const previous = { ...process.env };
  t.after(() => {
    process.env = previous;
  });
  Object.assign(process.env, {
    OMNI_ORIGIN: url,
    NEXT_PUBLIC_SUPABASE_URL: "https://auth.example.org",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-key",
    OMNI_OWNER_ID: "owner",
    OMNI_GUEST_EMAIL: "second@example.org",
    OMNI_GUEST_PASSWORD: "",
  });
  const login = t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      user: { id: "owner", email: "second@example.org" },
      access_token: "test",
      expires_in: 3600,
    }),
  );
  assert.equal(await guestRequest(request()), false);
  assert.equal(login.mock.callCount(), 0);
  process.env.OMNI_GUEST_PASSWORD = "test-password";
  assert.equal(await guestRequest(request()), false);
  assert.equal(login.mock.callCount(), 1);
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

test("Render cannot silently revert to an anonymous guest when both settings are missing", async (t) => {
  const previous = { ...process.env };
  t.after(() => {
    process.env = previous;
  });
  process.env.RENDER = "true";
  process.env.OMNI_ORIGIN = url;
  delete process.env.OMNI_GUEST_EMAIL;
  delete process.env.OMNI_GUEST_PASSWORD;
  assert.equal(await guestRequest(request()), false);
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
