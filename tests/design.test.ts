import { test } from "node:test";
import assert from "node:assert/strict";
import { previewFields, resumeAnswers } from "../lib/draft";
import { designedField, readProgram, encode } from "../lib/program";
import { prompt } from "../lib/generator";

test("restore only matching fields and requests", () => {
  const schema = 'root = Sheet([city])\ncity = Field("City","text",true,"")';
  const input = {
    tab: "a",
    schema,
    request: "form",
    values: { city: "Leeds" },
  };
  assert.deepEqual(resumeAnswers(input, "a", "form", schema), input.values);
  assert.deepEqual(resumeAnswers(input, "b", "form", schema), {});
  assert.deepEqual(resumeAnswers(input, "a", "other", schema), {});
  assert.deepEqual(
    resumeAnswers(input, "a", "form", schema.replace("City", "District")),
    {},
  );
  assert.deepEqual(
    resumeAnswers(input, "a", "form", schema.replace("text", "email")),
    {},
  );
  assert.equal(previewFields('call = TextBlock("Listen","VoicePill")\n'), "");
});
test("draft answers keep a visible branch across commit but drop hidden and changed conditions",()=>{
  const schema='root = Sheet([type, size])\ntype = Field("Type","choice",true,"Single|Set")\nsize = Field("Pieces","number",true,"","type=Set")';
  const saved={tab:"a",request:"print",schema,values:{type:"Set",size:"12"}};
  assert.deepEqual(resumeAnswers(saved,"a","print",schema),saved.values);
  assert.deepEqual(resumeAnswers(saved,"a","print",schema.replace("type=Set","type=Single")),{type:"Set"});
  assert.deepEqual(resumeAnswers({...saved,values:{...saved.values,type:"Single"}},"a","print",schema),{type:"Single"});
});
test("choice labels and user options survive registry encoding", () => {
  const control = designedField(
    'add required radio buttons "Shift" "Day" "Night"',
    "shift",
  )!;
  assert.equal(control.props.options, "Day|Night");
  assert.equal(control.props.required, true);
  assert.equal(control.props.control, "JellyRadio");
  const code = encode([control]);
  assert.deepEqual(readProgram(code), [control]);
  const rules = prompt("Add a time picker", code)[0].content;
  assert.ok(rules.includes("TimeWheel") && rules.includes("JellyRadio"));
  assert.ok(!rules.includes("Shredder"));
  assert.ok(
    prompt("Build an AccordionGallery", "")[0].content.includes(
      "AccordionGallery",
    ),
  );
});
