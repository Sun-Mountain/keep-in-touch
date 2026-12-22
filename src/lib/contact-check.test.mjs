import assert from "node:assert/strict";
import test from "node:test";
import { hasContactCheckMatch } from "./contact-check.js";

const contacts = [
  { email: "Jamie@example.test", phone: "(555) 123-4567" },
  { email: null, phone: null },
];

test("matches email case-insensitively and ignores phone formatting", () => {
  assert.equal(
    hasContactCheckMatch(contacts, " jamie@EXAMPLE.test ", ""),
    true,
  );
  assert.equal(hasContactCheckMatch(contacts, "", "5551234567"), true);
});

test("accepts either supplied value and returns false when neither matches", () => {
  assert.equal(
    hasContactCheckMatch(contacts, "other@example.test", "(555) 123-4567"),
    true,
  );
  assert.equal(
    hasContactCheckMatch(contacts, "other@example.test", "5550000000"),
    false,
  );
  assert.equal(hasContactCheckMatch(contacts, "", ""), false);
});
