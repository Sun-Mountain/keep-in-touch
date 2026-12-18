import assert from "node:assert/strict";
import test from "node:test";
import { parseContactSpreadsheet } from "./contact-spreadsheet.ts";

async function parseAddress(addressLine1) {
  const csv = `name,addressLine1\nContact,"${addressLine1}"`;
  const { rows } = await parseContactSpreadsheet(Buffer.from(csv), "csv");
  return rows[0];
}

test("splits a New Zealand address embedded in addressLine1", async () => {
  const row = await parseAddress(
    "9 Lochinvar place, Hairini, Tauranga, New Zealand 3112",
  );

  assert.equal(row.addressLine1, "9 Lochinvar place");
  assert.equal(row.addressLine2, "Hairini");
  assert.equal(row.addressCity, "Tauranga");
  assert.equal(row.addressRegion, "");
  assert.equal(row.addressPostalCode, "3112");
  assert.equal(row.addressCountry, "New Zealand");
});

test("splits a Netherlands postal code that precedes the city", async () => {
  const row = await parseAddress(
    "Meerkoet 41, 7943 SL, Meppel, The Netherlands",
  );

  assert.equal(row.addressLine1, "Meerkoet 41");
  assert.equal(row.addressLine2, "");
  assert.equal(row.addressCity, "Meppel");
  assert.equal(row.addressRegion, "");
  assert.equal(row.addressPostalCode, "7943 SL");
  assert.equal(row.addressCountry, "The Netherlands");
});

test("keeps unavailable region and postal fields blank", async () => {
  const row = await parseAddress(
    "9 Lochinvar place, Hairini, Tauranga, New Zealand",
  );

  assert.equal(row.addressLine1, "9 Lochinvar place");
  assert.equal(row.addressLine2, "Hairini");
  assert.equal(row.addressCity, "Tauranga");
  assert.equal(row.addressRegion, "");
  assert.equal(row.addressPostalCode, "");
  assert.equal(row.addressCountry, "New Zealand");
});

test("splits a US address and moves an apartment into addressLine2", async () => {
  const row = await parseAddress(
    "123 Main Street, Apt 4, Springfield, IL 62704, USA",
  );

  assert.equal(row.addressLine1, "123 Main Street");
  assert.equal(row.addressLine2, "Apt 4");
  assert.equal(row.addressCity, "Springfield");
  assert.equal(row.addressRegion, "IL");
  assert.equal(row.addressPostalCode, "62704");
  assert.equal(row.addressCountry, "United States");
});

test("does not split a street address when its other fields are already populated", async () => {
  const csv = [
    "name,addressLine1,addressCity,addressRegion,addressPostalCode,addressCountry",
    'Contact,"123 Main Street, Apt 4",Springfield,IL,62704,United States',
  ].join("\n");
  const { rows } = await parseContactSpreadsheet(Buffer.from(csv), "csv");

  assert.equal(rows[0].addressLine1, "123 Main Street, Apt 4");
  assert.equal(rows[0].addressLine2, "");
  assert.equal(rows[0].addressCity, "Springfield");
});
