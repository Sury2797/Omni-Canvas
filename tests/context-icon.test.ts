import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { contextIcon, symbolNames } from "../lib/context-icon";

test("field icons follow metadata, with word boundaries and typed fallbacks", () => {
  for (const [label, kind, name] of [
    ["Theme", "choice", "palette"],
    ["Total depth calculator", "generated", "calculator"],
    ["Tax rate", "number", "percent"],
    ["Photo", "file", "paperclip"],
    ["Full name *", "text", "user"],
    ["contactEmail", "text", "mail"],
    ["contact_phone", "text", "phone"],
    ["User name", "email", "mail"],
    ["Company name", "text", "building-2"],
    ["Kiln reference", "text", "hash"],
    ["Shelf depth", "number", "ruler"],
    ["Update", "text", "type"],
    ["<svg onload=...>", "number", "hash"],
    ["", "unknown", "type"],
  ]) {
    assert.equal(contextIcon(label, kind), name, label);
    assert.ok(symbolNames.includes(name));
  }
});

test("all symbols resolve to local Iconify Lucide vectors", () => {
  const data = JSON.parse(
    readFileSync("node_modules/@iconify-json/lucide/icons.json", "utf8"),
  );
  for (const name of symbolNames) {
    const icon = data.icons[name] ?? data.icons[data.aliases[name]?.parent];
    assert.match(icon.body, /currentColor/, name);
    assert.doesNotMatch(
      icon.body,
      /<script|foreignObject|href=|url\(|\son\w+=/i,
    );
  }
});
