import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_OUTREACH_MESSAGE,
  MAX_OUTREACH_RECIPIENTS,
  createSmsDraftHref,
  formatOutreachAddress,
  groupOutreachRecipients,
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
  assert.match(DEFAULT_OUTREACH_MESSAGE, /\{\{firstName\}\}/);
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

test("combines selected contacts at the same address for email and text", () => {
  const contacts = [
    {
      id: "1",
      name: "Jamie Taylor",
      email: "jamie@example.test",
      phone: "+15551234567",
      addressLine1: "123 Test Street",
      addressLine2: null,
      addressCity: "Testville",
      addressRegion: "Test State",
      addressPostalCode: "12345",
      addressCountry: null,
    },
    {
      id: "2",
      name: "Alex Taylor",
      email: "alex@example.test",
      phone: "+15559876543",
      addressLine1: " 123 TEST STREET ",
      addressLine2: "",
      addressCity: "TESTVILLE",
      addressRegion: "TEST STATE",
      addressPostalCode: "12345",
      addressCountry: "",
    },
  ];

  const emailGroups = groupOutreachRecipients(contacts, "email");
  assert.equal(emailGroups.length, 1);
  assert.equal(emailGroups[0].name, "Jamie Taylor and Alex Taylor");
  assert.equal(emailGroups[0].firstName, "Jamie and Alex");
  assert.deepEqual(emailGroups[0].recipients, [
    "jamie@example.test",
    "alex@example.test",
  ]);
  assert.deepEqual(
    groupOutreachRecipients(contacts, "text")[0].recipients,
    ["+15551234567", "+15559876543"],
  );
});

test("renders first-name placeholders without changing full-name placeholders", () => {
  assert.equal(
    renderOutreachTemplate(
      "Hi {{firstName}} and {{name}}",
      "Jamie Taylor and Alex Taylor",
      undefined,
      "Jamie and Alex",
    ),
    "Hi Jamie and Alex and Jamie Taylor and Alex Taylor",
  );
});

test("formats SMS drafts for Apple Messages and standard SMS handlers", () => {
  const numbers = ["+15551234567", "+15559876543"];
  const body = "Hello there";

  assert.equal(
    createSmsDraftHref(numbers, body, true),
    "sms://open?addresses=+15551234567,+15559876543&body=Hello%20there",
  );
  assert.equal(
    createSmsDraftHref(numbers, body, false),
    "sms:+15551234567,+15559876543?body=Hello%20there",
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
