import test from "node:test";
import assert from "node:assert/strict";
import {
  inspectJson,
  jsonForm,
  rebuildJson,
  operations,
  jsonRows,
} from "../lib/structured";
test("nested JSON round trips typed edits while preserving nulls and string IDs", () => {
  const { original, values } = jsonForm(
    '{"items":[{"id":"00034","size":2,"visible":false}],"note":null}',
  );
  assert.deepEqual(
    JSON.parse(rebuildJson(original, { ...values, key1: "3", key2: "true" })),
    { items: [{ id: "00034", size: 3, visible: true }], note: null },
  );
  assert.throws(() => inspectJson('{"id":9007199254740993}'));
  assert.throws(() => jsonRows('[{"__proto__":{"secret":true}}]'));
  assert.throws(() => rebuildJson(original, { ...values, key1: "" }));
});
test("read OpenAPI metadata, identify unbound parameters and never run a method", () => {
  const ops = operations(
    JSON.stringify({
      openapi: "3.1",
      paths: {
        "/items": {
          get: {
            parameters: [
              { in: "query", name: "n", schema: { type: "integer" } },
            ],
          },
          delete: { parameters: [{ $ref: "#/x" }] },
        },
      },
    }),
  );
  assert.equal(ops[0].params?.[0].schema.type, "integer");
  assert.equal(ops[1].params, null);
});
