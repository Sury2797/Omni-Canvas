import test from "node:test";
import assert from "node:assert/strict";
import { fallTime, altitude } from "../lib/physics";
test("constant acceleration in metres and seconds", () => {
  assert.equal(fallTime(19.6, 9.8, 0), 2);
  assert.equal(altitude(19.6, 9.8, 0, 2), 0);
  assert.ok(fallTime(20, 3.71, 0) > fallTime(20, 9.8, 0));
  assert.ok(Math.abs(altitude(10, 5, 2, fallTime(10, 5, 2))) < 1e-9);
});
