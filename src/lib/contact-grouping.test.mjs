import assert from "node:assert/strict";
import test from "node:test";
import {
  groupContactsByAddress,
  hasMailingAddress,
} from "./contact-grouping.js";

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
