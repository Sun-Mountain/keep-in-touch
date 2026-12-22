import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { expect, test } from "@playwright/test";

let testEmail: string | undefined;

test.afterEach(async () => {
  if (!testEmail) return;

  const client = new Client({
    connectionString: process.env.PLAYWRIGHT_DATABASE_URL,
  });
  await client.connect();
  try {
    await client.query('DELETE FROM "User" WHERE email = $1', [testEmail]);
  } finally {
    await client.end();
    testEmail = undefined;
  }
});

test("saves each user's Google OAuth client secret encrypted", async ({ page }) => {
  testEmail = `gmail-oauth-${randomUUID()}@example.test`;
  const clientSecret = "test-google-oauth-client-secret";

  await page.goto("/");
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Your name").fill("Playwright Test");
  await page.getByLabel("Email address").fill(testEmail);
  await page.getByLabel("Password").fill("playwright-test-password");
  await page.getByRole("button", { name: "Create your account" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByLabel("Google OAuth client ID").fill(
    "test-client.apps.googleusercontent.com",
  );
  await page.getByLabel("Google OAuth client secret").fill(clientSecret);
  await page.getByRole("button", { name: "Save Google OAuth settings" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Google OAuth settings saved. Connect Gmail again to use this OAuth app.",
  );
  await expect(page.getByRole("link", { name: "Connect Gmail" })).toBeVisible();

  const client = new Client({
    connectionString: process.env.PLAYWRIGHT_DATABASE_URL,
  });
  await client.connect();
  try {
    const result = await client.query(
      `SELECT config."clientId", config."encryptedClientSecret"
       FROM "GmailOAuthConfig" config
       JOIN "User" account ON account.id = config."userId"
       WHERE account.email = $1`,
      [testEmail],
    );
    assert.equal(result.rowCount, 1);
    assert.equal(result.rows[0].clientId, "test-client.apps.googleusercontent.com");
    assert.match(result.rows[0].encryptedClientSecret, /^v1\./);
    assert.notEqual(result.rows[0].encryptedClientSecret, clientSecret);
  } finally {
    await client.end();
  }
});
