import { test } from "node:test";
import assert from "node:assert/strict";
import { route, refersToSelection, shouldGenerate } from "../lib/local";
import { prompt } from "../lib/generator";
import { readProgram, validateGeneration, encode } from "../lib/program";
import { previewProgram } from "../lib/draft";
import { samplePlot } from "../lib/plot";
test("graph samples use current parameters, preserve holes and handle bad bounds", () => {
  const plot = {
    label: "Y",
    axis: "Time",
    expression: "speed*x",
    start: "0",
    end: "duration",
  };
  assert.equal(
    samplePlot(plot, { duration: 3 }).error,
    "Fill in the inputs to see the graph.",
  );
  assert.equal(samplePlot(plot, { duration: -1, speed: 1 }).points.length, 0);
  assert.equal(
    samplePlot(plot, { duration: 3, speed: 4 }).points.at(-1)?.y,
    12,
  );
  const broken = samplePlot(
    { ...plot, start: "-1", end: "1", expression: "1/x" },
    {},
  );
  assert.equal(broken.points[(broken.points.length - 1) / 2].y, null);
  const polar = samplePlot(
    { ...plot, end: "1", expression: "cos(x)+sin(x)+log(exp(x))" },
    {},
  );
  assert.equal(polar.points[0].y, 1);
});

const curve = [
  "root = Sheet([speed, path])",
  'speed = Field("Speed (m/s)","number",true,"")',
  'path = Plot("Distance (m)","Time (s)","speed*x","0","20")',
].join("\n");

test("a question that explicitly asks for interactive output can yield a sheet", () => {
  const request =
    "How far can it travel? Show me an interactive graph with a speed input";
  assert.notEqual(route(request, false), "explain");
  assert.match(prompt(request, "")[0].content, /Plot/);
  assert.equal(route("How do interactive graphs work?", false), "explain");
  assert.equal(route("What is a tracker?", false), "explain");
});
test("selecting an existing tool does not hijack an unrelated new creation", () => {
  assert.equal(
    refersToSelection("Show me a new interface for sorting shells"),
    false,
  );
  assert.equal(refersToSelection("Show me a chart of these inputs"), true);
  assert.equal(refersToSelection("Add another field to this"), true);
  assert.equal(refersToSelection("Make a graph of these values"), true);
});
test("creative briefs referring to jobs or sources are not sent straight to search", () => {
  for (const request of [
    "Show me a board to track my job applications",
    "Show me an interactive map of research topics with editable weights",
  ]) {
    assert.equal(shouldGenerate(request, route(request, false)), true);
  }
  assert.equal(
    shouldGenerate("Find remote jobs", route("Find remote jobs", false)),
    false,
  );
});
test("curve generation survives partial delivery, validation and reversible editing", () => {
  const result = validateGeneration(
    "Build an interactive graph with speed",
    "",
    curve,
  );
  assert.equal(result.type, "sheet");
  assert.equal(previewProgram(curve).ready, 2);
  assert.deepEqual(readProgram(encode(readProgram(curve))), readProgram(curve));
  for (const bad of [
    "window.alert(x)",
    "speed*y",
    "unknown(x)",
    "speed",
    "x^",
    "x+constructor",
  ]) {
    assert.throws(() => readProgram(curve.replace("speed*x", bad)));
  }
  assert.throws(() => readProgram(curve.replace('"20"', '"0"')));
  assert.throws(() => readProgram(curve.replace('"20"', '"unknown"')));
});
