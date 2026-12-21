import test from "node:test";
import assert from "node:assert/strict";
import { publicIPv4 } from "../lib/browse";
import { destination } from "../lib/extract";
import { normalizeSpeech } from "../lib/speech";
import { parseCaptions, exportCaptions } from "../lib/roomMedia";
import { readProgram, encode, mergeProgram } from "../lib/program";
import { prompt } from "../lib/generator";
import { needsGoal } from "../lib/local";

test("a new field can be referenced later in the same request", () => {
  assert.equal(
    needsGoal("Add a text field named Topic. Bind two searches to that field."),
    false,
  );
  assert.equal(needsGoal("Bind two searches to that field."), true);
  assert.equal(needsGoal("Add a field and summarize this document."), true);
});

test("reader accepts only public HTTPS destinations and global unicast IPv4 addresses", () => {
  for (const s of [
    "127.0.0.1",
    "10.2.0.1",
    "169.254.169.254",
    "192.168.1.1",
    "224.0.0.1",
    "100.64.0.1",
    "198.18.0.1",
    "::1",
    "0.0.0.0",
    "168.63.129.16",
  ])
    assert.equal(publicIPv4(s), false, s);
  assert.equal(publicIPv4("93.184.216.34"), true);
  for (const raw of [
    "http://example.org/",
    "https://dev.local",
    "https://user@example.org",
    "https://example.org:8000",
    "https://localhost",
    "https://[::1]/",
  ])
    assert.throws(() => destination(raw));
});
test("speech normalizes incomplete timestamps for both caption formats", () => {
  const cues = normalizeSpeech(
    [
      { text: " First   line ", timestamp: [0.1234, 1.6544] },
      { text: "Second", timestamp: [1.78, null] },
    ],
    3.23,
  );
  for (const format of ["srt", "vtt"] as const)
    assert.deepEqual(parseCaptions(exportCaptions(cues, format)), cues);
  assert.throws(() => normalizeSpeech([], 1));
});
test("OpenUI media and public fields survive named edits and reject missing and private bindings", () => {
  const code =
    'root = Sheet([topic, wiki, speech])\ntopic = Field("Public topic", "text", false, "")\nwiki = Lookup("Sources", "links", "{topic}")\nspeech = Transcript("Recording")';
  assert.deepEqual(readProgram(encode(readProgram(code))), readProgram(code));
  assert.match(
    prompt("Make a recording workspace", "")[0].content,
    /Transcript/,
  );
  for (const invalid of [
    code.replace("{topic}", "{other}"),
    code.replace('"text"', '"email"'),
    code.replace('"text"', '"file"'),
  ])
    assert.throws(() => readProgram(invalid));
  const merged = mergeProgram(
    code,
    'root = Sheet([topic, wiki, speech, more])\nmore = Lookup("Papers", "papers", "{topic}")',
    1,
    1,
  );
  assert.equal(readProgram(merged).length, 4);
});
