import { test } from "node:test";
import { prompt as generationPrompt } from "../lib/generator";
import assert from "node:assert/strict";
import { calculate, isDirectToolRequest, route } from "../lib/local";
import { readProgram } from "../lib/program";
import { previewFields } from "../lib/draft";
import * as program from "../lib/program";
import { collect } from "../lib/stream";
import { POST } from "../app/api/search/route";
import { readServiceStream } from "../lib/service-stream";
test("public search rejects writes and foreign origins and streams only a real read", async (t) => {
  const url = "http://127.0.0.1:3211";
  const request = (action: string, origin = url) =>
    POST(
      new Request(url + "/api/search", {
        method: "POST",
        headers: {
          host: "127.0.0.1:3211",
          origin,
          "content-type": "application/json",
        },
        body: JSON.stringify({ action, query: "kiln" }),
      }),
    );
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(String(url));
    return Response.json(
      String(url).includes("wikipedia")
        ? {
            query: {
              search: [
                { title: "Firing clay", pageid: 12, snippet: "Clay kiln" },
              ],
            },
          }
        : { message: { items: [] } },
    );
  });
  assert.equal((await request("run")).status, 400);
  assert.equal(
    (await request("research", "https://outside.example")).status,
    403,
  );
  assert.equal(calls.length, 0);
  const stages: string[] = [];
  const reply = await readServiceStream(await request("research"), (s) =>
    stages.push(s),
  );
  assert.ok(stages.length);
  assert.equal(calls.length, 2);
  assert.equal(reply.result?.rows[0]?.Title, "Firing clay");
});
import { routeStream, providers } from "../lib/cloudRouter";

test("specific calculators and new creations reach generation even after arithmetic", () => {
  for (const input of [
    "create a fitness calculator",
    "build a running pace calc with inputs for distance and time",
    "make a budget calculator with a comparison table",
    "create a calculator to estimate API costs",
    "build a garden watering tracker with a weekly target",
  ])
    assert.equal(route(input, true), "generate", input);
  assert.equal(route("let me change those numbers", true), "calculator");
  assert.equal(route("open calculator", false), "calculator");
  assert.equal(route("turn it into a fitness calculator", true), "generate");
  assert.equal(
    route("turn that answer into a calculator I can reuse", true),
    "calculator",
  );
});
test("concrete local commands keep private media and files on device", () => {
  assert.equal(route("Make a dual video comparison player", false), "room");
  for (const request of [
    "Compare my files",
    "Draft an email",
    "Make a dual video comparison player",
    "Open a blank table",
  ])
    assert.equal(isDirectToolRequest(request), true, request);
  for (const request of [
    "Create a cost comparison calculator",
    "Make a table of my goals",
    "Draft an email form",
    "How do I compare files?",
  ])
    assert.equal(isDirectToolRequest(request), false, request);
});
test("undefined intermediate calculations do not become believable numbers", () => {
  assert.equal(calculate("1 / (1 / 0)"), null);
  const blocks = readProgram(
    'root = Sheet([x,y])\nx = Field("X","number",true,"")\ny = Formula("Y","1/(1/x)")',
  );
  assert.ok(Number.isNaN(program.results(blocks, { x: "0" }).y));
  assert.equal(program.results(blocks, { x: "8" }).y, 8);
});

const unit =
  'root = Sheet([d,t,pace,speed,plot])\nd = Field("km","number",true,"")\nt = Field("min","number",true,"")\npace = Formula("Minutes / km","t/d")\nspeed = Formula("km/h","60 / pace")\nplot = Bars("Compare","pace|speed")';
test("choice factors bind to actual options, preserving zero and rejecting missing factors", () => {
  const code =
    'root = Sheet([size,cost,total])\nsize = Field("Size","choice",true,"Small|Large")\ncost = Field("Price","number",true,"")\ntotal = Formula("Total","pick(size,0,2)*cost")';
  const blocks = readProgram(code);
  assert.equal(program.results(blocks, { cost: "3" }).total, undefined);
  assert.equal(program.results(blocks, { cost: "3", size: "Small" }).total, 0);
  assert.equal(program.results(blocks, { cost: "3", size: "Large" }).total, 6);
  assert.throws(() => readProgram(code.replace("0,2", "2")));
});
test("generated calculators keep precise controls and omit unrequested banner effects", () => {
  const code =
    'root = Sheet([h,km,total])\nh = TextBlock("Distance","TechText")\nkm = Field("Kilometers","number",true,"","","CometDial")\ntotal = Formula("Meters","km*1000")';
  const result = program.validateGeneration(
    "create a distance converter",
    "",
    code,
  );
  assert.equal(result.type, "sheet");
  assert.doesNotMatch(result.code, /CometDial|TechText/);
});
test("a tool streams beyond four lines, validates dependencies and handles blanks and zero", () => {
  const blocks = readProgram(unit);
  assert.equal(readProgram(previewFields(unit + "\n")).length, 5);
  assert.equal(program.results(blocks, { d: "5", t: "25" }).speed, 12);
  assert.equal(program.results(blocks, { d: "5", t: "0" }).pace, 0);
  assert.equal(program.results(blocks, { d: "", t: "25" }).speed, undefined);
  assert.ok(Number.isNaN(program.results(blocks, { d: "0", t: "25" }).pace));
  assert.throws(() => readProgram(unit.replace("pace|speed", "pace|missing")));
});

test("a requested calculator cannot ship a static answer or unrelated board", () => {
  const validate = (output: string) =>
    program.validateGeneration("create fitness calculator", "", output);
  assert.throws(() =>
    validate('root = Sheet([info])\ninfo = TextBlock("Done")'),
  );
  assert.throws(() =>
    validate('root = Sheet([grid])\ngrid = DataGrid("Log","Date|Value")'),
  );
  assert.doesNotThrow(() =>
    validate(
      'root = Sheet([question])\nquestion = Ask("Which metric?","Pace|Speed")',
    ),
  );
  assert.throws(() => validate(unit), /Ask which outcome/);
  for (const text of [
    "create fitness calc",
    "Can you make me a fitness calculator?",
    "a travel estimator",
    "Check documentation for my older code",
    "Export captions as VTT",
    "Display four live charts",
  ]) {
    assert.throws(
      () => program.validateGeneration(text, "", unit),
      /Ask which outcome/,
    );
  }
  assert.doesNotThrow(() =>
    program.validateGeneration(
      "create fitness calc\nClarification requested: What metric?\nUser chose: running pace and speed",
      "",
      unit,
    ),
  );
  assert.doesNotThrow(() =>
    program.validateGeneration(
      "calculate running pace with a pace calculator",
      "",
      unit,
    ),
  );
  assert.throws(() =>
    validate(unit.replace("t/d", "500").replace("60 / pace", "500")),
  );
});

test("malformed programs get one repair, without accepting the failed draft", async () => {
  const signal = new AbortController().signal;
  let calls = 0;
  const run = routeStream(
    providers({ GEMINI_FREE_ONLY: "yes", GEMINI_API_KEY: "local-test" }),
    [],
    signal,
    async () => {
      const content = ++calls === 1 ? 'root = Bad("x")' : unit;
      return new Response(
        "data: " +
          JSON.stringify({
            choices: [{ delta: { content }, finish_reason: "stop" }],
          }) +
          "\n\ndata: [DONE]\n\n",
      );
    },
    (code) => {
      readProgram(code);
    },
  );
  const answer = await collect(run, signal, () => {});
  assert.equal(answer.code, unit);
  assert.equal(calls, 2);
});

test("mixed action repair keeps the request and drops the rejected action", async () => {
  const signal = new AbortController().signal;
  const request = "What is a tracker?";
  const invalid =
    'root = Sheet([a,b])\na = TextBlock("Draft")\nb = OpenTool("room", "unrelated")';
  const valid =
    'root = Sheet([a])\na = TextBlock("A tracker records changes over time.")';
  let calls = 0;
  const result = routeStream(
    providers({ GEMINI_FREE_ONLY: "yes", GEMINI_API_KEY: "local-test" }),
    [
      { role: "system", content: "Render" },
      { role: "user", content: request },
    ],
    signal,
    async (_, init) => {
      const { messages } = JSON.parse(String(init?.body));
      if (++calls === 2) {
        assert.equal(messages.at(-1).content, request);
        assert.equal(messages.length, 2);
        assert.match(messages[0].content, /Start fresh/);
      }
      const content = calls === 1 ? invalid : valid;
      return new Response(
        "data: " +
          JSON.stringify({
            choices: [{ delta: { content }, finish_reason: "stop" }],
          }) +
          "\n\ndata: [DONE]\n\n",
      );
    },
    (code) => {
      program.validateGeneration(request, "", code);
    },
  );
  assert.equal((await collect(result, signal, () => {})).code, valid);
  assert.equal(calls, 2);
});

test("questions and literal labels do not trigger tools or cancellation", () => {
  assert.throws(() =>
    program.validateGeneration(
      "What is a tracker?",
      "",
      'root = Sheet([g])\ng = DataGrid("Log","Day|Metric")',
    ),
  );
  assert.throws(() => program.validateGeneration("Explain gravity", "", unit));
  assert.doesNotThrow(() =>
    program.validateGeneration(
      "Explain gravity",
      "",
      'root = Sheet([a])\na = TextBlock("Masses attract.")',
    ),
  );
  assert.equal(route("Why do websites use cookies?", false), "explain");
  const rules = generationPrompt("What is momentum? (music playing)", "")[0]
    .content;
  assert.equal(route("Show the status of my model request", false), "explain");
  assert.notEqual(route("Build a model progress tracker", false), "explain");
  assert.match(rules, /TextBlock/);
  assert.doesNotMatch(rules, /OpenTool|DataGrid/);
  assert.equal(route("How do I stop an email from sending?", false), "explain");
  assert.equal(route("create a form with a stop time field", false), "form");
  assert.equal(route("cancel", false), "cancel");
});

test("malformed numeric expressions cannot ship as working results", () => {
  for (const exp of ["a +", "a / (", "a a", "a ** 2", "1.2.3"])
    assert.throws(
      () =>
        readProgram(
          'root = Sheet([a,b])\na = Field("A","number",true,"")\nb = Formula("B","' +
            exp +
            '")',
        ),
      exp,
    );
});
test("a selected board is refined without losing columns or using its records as a prompt", () => {
  const answer =
    'root = Sheet([log])\nlog = DataGrid("Press runs","Stock|Date|Copies")';
  const prev = ["Date", "Stock"];
  assert.equal(program.validateGridEdit(answer, prev).type, "grid");
  assert.throws(() =>
    program.validateGridEdit(answer.replace("Date|", ""), prev),
  );
  assert.throws(() =>
    program.validateGridEdit(answer.replace("Date|", "Stock|"), prev),
  );
  assert.throws(() =>
    program.validateGridEdit(
      'root = Sheet([op])\nop = OpenTool("jobs","press")',
      prev,
    ),
  );
});
