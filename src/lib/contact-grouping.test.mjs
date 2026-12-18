import assert from "node:assert/strict";
import test from "node:test";
import {
  CONTACT_INFO_FILTER_OPTIONS,
  CONTACT_SORT_OPTIONS,
  groupContactsByAddress,
  hasMissingContactInfo,
  hasMailingAddress,
  matchesContactInfoFilter,
  sortContacts,
} from "./contact-grouping.js";

test("filters contacts by missing email and phone information", () => {
  const missingInfo = { email: null, phone: null };
  const hasEmail = { email: "alex@example.test", phone: null };
  const hasPhone = { email: null, phone: "+15551234567" };
  const hasBoth = { email: "alex@example.test", phone: "+15551234567" };

  assert.equal(hasMissingContactInfo(missingInfo), true);
  assert.equal(hasMissingContactInfo(hasEmail), false);
  assert.equal(hasMissingContactInfo(hasPhone), false);
  assert.equal(matchesContactInfoFilter(missingInfo, "missing"), true);
  assert.equal(matchesContactInfoFilter(hasEmail, "missing"), false);
  assert.equal(matchesContactInfoFilter(hasEmail, "email-only"), true);
  assert.equal(matchesContactInfoFilter(hasPhone, "email-only"), false);
  assert.equal(matchesContactInfoFilter(hasBoth, "email-only"), false);
  assert.equal(matchesContactInfoFilter(hasPhone, "phone-only"), true);
  assert.equal(matchesContactInfoFilter(hasEmail, "phone-only"), false);
  assert.equal(matchesContactInfoFilter(hasBoth, "phone-only"), false);
  assert.equal(matchesContactInfoFilter(hasPhone, "available"), true);
  assert.equal(matchesContactInfoFilter(missingInfo, "available"), false);
  assert.equal(matchesContactInfoFilter(missingInfo, "all"), true);
  assert.deepEqual(
    CONTACT_INFO_FILTER_OPTIONS.map((option) => option.value),
    ["all", "missing", "email-only", "phone-only", "available"],
  );
});

test("sorts contacts by first and last names in either direction", () => {
  const contacts = [
    { id: "1", name: "Grace Hopper" },
    { id: "2", name: "Ada Lovelace" },
    { id: "3", name: "Alan Turing" },
    { id: "4", name: "Zoe Lovelace" },
  ];

  assert.deepEqual(
    sortContacts(contacts).map((contact) => contact.name),
    ["Ada Lovelace", "Alan Turing", "Grace Hopper", "Zoe Lovelace"],
  );
  assert.deepEqual(
    sortContacts(contacts, "first-desc").map((contact) => contact.name),
    ["Zoe Lovelace", "Grace Hopper", "Alan Turing", "Ada Lovelace"],
  );
  assert.deepEqual(
    sortContacts(contacts, "last-asc").map((contact) => contact.name),
    ["Grace Hopper", "Ada Lovelace", "Zoe Lovelace", "Alan Turing"],
  );
  assert.deepEqual(
    sortContacts(contacts, "last-desc").map((contact) => contact.name),
    ["Alan Turing", "Zoe Lovelace", "Ada Lovelace", "Grace Hopper"],
  );
  assert.deepEqual(
    CONTACT_SORT_OPTIONS.map((option) => option.value),
    ["first-asc", "first-desc", "last-asc", "last-desc"],
  );
  assert.deepEqual(
    contacts.map((contact) => contact.name),
    ["Grace Hopper", "Ada Lovelace", "Alan Turing", "Zoe Lovelace"],
  );
});

test("groups complete addresses after normalizing case and whitespace", () => {
  const contacts = [
    {
      id: "1",
      addressLine1: "123 Main Street",
      addressLine2: null,
      addressCity: "Portland",
      addressRegion: "Oregon",
      addressPostalCode: "97201",
      addressCountry: null,
    },
    {
      id: "2",
      addressLine1: " 123   MAIN STREET ",
      addressLine2: "",
      addressCity: "PORTLAND",
      addressRegion: "OREGON",
      addressPostalCode: "97201",
      addressCountry: "",
    },
    {
      id: "3",
      addressLine1: "123 Main Street",
      addressLine2: "Apt 2",
      addressCity: "Portland",
      addressRegion: "Oregon",
      addressPostalCode: "97201",
      addressCountry: null,
    },
    {
      id: "4",
      addressLine1: "123 Main Street",
      addressLine2: null,
      addressCity: null,
      addressRegion: "Oregon",
      addressPostalCode: "97201",
      addressCountry: null,
    },
  ];

  const groups = groupContactsByAddress(contacts);
  assert.deepEqual(
    groups.map((group) => group.contacts.map((contact) => contact.id)),
    [["1", "2"], ["3"], ["4"]],
  );
  assert.equal(groups[0].key !== null, true);
  assert.equal(groups[2].key, null);
});

test("groups international addresses when region and postal code are absent", () => {
  const contacts = [
    {
      id: "1",
      addressLine1: "9 Lochinvar Place",
      addressLine2: "Hairini",
      addressCity: "Tauranga",
      addressRegion: "",
      addressPostalCode: "",
      addressCountry: "New Zealand",
    },
    {
      id: "2",
      addressLine1: "9 LOCHINVAR PLACE",
      addressLine2: "HAIRINI",
      addressCity: "TAURANGA",
      addressRegion: null,
      addressPostalCode: null,
      addressCountry: "new zealand",
    },
    {
      id: "3",
      addressLine1: "10 Other Street",
      addressLine2: null,
      addressCity: "Tauranga",
      addressRegion: null,
      addressPostalCode: null,
      addressCountry: null,
    },
  ];

  const groups = groupContactsByAddress(contacts);
  assert.deepEqual(
    groups.map((group) => group.contacts.map((contact) => contact.id)),
    [["1", "2"], ["3"]],
  );
  assert.ok(groups[0].key);
  assert.equal(groups[1].key, null);
});

test("accepts a country as the required location detail for a mailing address", () => {
  assert.equal(
    hasMailingAddress({
      addressLine1: "9 Lochinvar Place",
      addressLine2: "Hairini",
      addressCity: "Tauranga",
      addressRegion: null,
      addressPostalCode: null,
      addressCountry: "New Zealand",
    }),
    true,
  );
  assert.equal(
    hasMailingAddress({
      addressLine1: "9 Lochinvar Place",
      addressLine2: null,
      addressCity: "Tauranga",
      addressRegion: null,
      addressPostalCode: null,
      addressCountry: null,
    }),
    false,
  );
});
