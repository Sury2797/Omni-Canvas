import test from "node:test";
import assert from "node:assert/strict";
import {formProgram} from "../lib/legacyForms";
import { effects, type Effect } from "../lib/effects";
import {
  designProgram,
  readProgram,
  encode,
  checkAnswers,
  cleanAnswers,
  mergeProgram,
} from "../lib/program";
import { collect } from "../lib/stream";
test("accept each named treatment and control only with its own schema", () => {
  for (const name of Object.keys(effects) as Effect[]) {
    const code = designProgram(name, "My plan");
    assert.equal(encode(readProgram(code)), code, name);
  }
  for (const bad of [
    'TextBlock("Hi","https://example.org")',
    'Field("Budget","file",false,"","","ElasticSlider")',
    'TextBlock("X","SpringCheck")',
    'TextBlock("Label","Aurora","script")',
  ])
    assert.throws(() => readProgram("root = Sheet([a])\na = " + bad));
});
test("workshop team condition is enforced at review", () => {
  const code = formProgram("Workshop application"),
    values = {
      name: "A",
      email: "a@example.org",
      attendance: "Team",
      project: "Paper",
      consent: "Yes",
    };
  assert.throws(() => checkAnswers(code, values), /Team name/);
  assert.equal(checkAnswers(code, { ...values, team: "Press" }).team, "Press");
  assert.ok(
    !(
      "team" in
      cleanAnswers(code, { ...values, attendance: "Individual", team: "Press" })
    ),
  );
});
test("OpenUI streamed fields keep unicode across byte splits and flush terminal marker", async () => {
  const code =
    'root = Sheet([title,stars])\ntitle = TextBlock("Étude 🌱","ShinyText")\nstars = Field("Score","number",false,"","","PeekRating")';
  const bytes = new TextEncoder().encode(
    [...code]
      .map(
        (content) =>
          "data: " +
          JSON.stringify({
            id: "f",
            object: "chat.completion.chunk",
            choices: [{ index: 0, delta: { content } }],
          }) +
          "\r\n\r\n",
      )
      .join("") + "data: [DONE]",
  );
  for (const width of [1, 43, bytes.length]) {
    const stream = new ReadableStream({
      start(c) {
        for (let i = 0; i < bytes.length; i += width)
          c.enqueue(bytes.slice(i, i + width));
        c.close();
      },
    });
    const result = await collect(
      new Response(stream),
      new AbortController().signal,
      () => {},
    );
    assert.equal(
      mergeProgram("", result.code, 0, 0),
      encode(readProgram(code)),
    );
  }
});
