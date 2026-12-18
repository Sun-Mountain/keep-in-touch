import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_OUTREACH_MESSAGE,
  MAX_OUTREACH_RECIPIENTS,
  formatOutreachAddress,
  renderOutreachDraftMessage,
  renderOutreachTemplate,
} from "./contact-outreach.js";

test("renders every name placeholder as literal contact text", () => {
  assert.equal(
    renderOutreachTemplate("Hi {{name}}; {{ NAME }}", "$& Casey"),
    "Hi $& Casey; $& Casey",
  );
});

test("defines a bounded outreach batch and a default message", () => {
  assert.equal(MAX_OUTREACH_RECIPIENTS, 25);
  assert.match(DEFAULT_OUTREACH_MESSAGE, /\{\{name\}\}/);
});

test("formats the address for outreach drafts and omits blank fields", () => {
  assert.equal(
    formatOutreachAddress({
      addressLine1: " 123 Main Street ",
      addressLine2: " Apt 4B ",
      addressCity: "Portland",
      addressRegion: "Oregon",
      addressPostalCode: "97201",
      addressCountry: "United States",
    }),
    "123 Main Street\nApt 4B\nPortland, Oregon, 97201\nUnited States",
  );
  assert.equal(
    formatOutreachAddress({
      addressLine1: "123 Main Street",
      addressLine2: null,
      addressCity: "Portland",
      addressRegion: null,
      addressPostalCode: "97201",
      addressCountry: null,
    }),
    "123 Main Street\nPortland, 97201",
  );
});

test("renders the exact message with a blank line before the address confirmation", () => {
  assert.equal(
    renderOutreachDraftMessage(
      "Hi {{name}},\n\nThanks!",
      "Jamie Taylor",
      {
        addressLine1: "123 Test Street",
        addressLine2: null,
        addressCity: "Testville",
        addressRegion: "Test State",
        addressPostalCode: "12345",
        addressCountry: null,
      },
    ),
    "Hi Jamie Taylor,\n\nThanks!\n\nIs this address still correct?\n123 Test Street\nTestville, Test State, 12345",
  );
});

test("inserts only the formatted address where the address placeholder appears", () => {
  assert.equal(
    renderOutreachDraftMessage(
      "Hi {{name}},\n\nPlease check:\n{{ address }}\n\nThanks!",
      "Jamie Taylor",
      {
        addressLine1: "123 Test Street",
        addressLine2: null,
        addressCity: "Testville",
        addressRegion: "Test State",
        addressPostalCode: "12345",
        addressCountry: null,
      },
    ),
    "Hi Jamie Taylor,\n\nPlease check:\n123 Test Street\nTestville, Test State, 12345\n\nThanks!",
  );
});
