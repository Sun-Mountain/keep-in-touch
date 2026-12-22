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

test("creates a share link that hides contact details on a miss and can be revoked", async ({
  page,
}) => {
  testEmail = `contact-check-${randomUUID()}@example.test`;

  await page.goto("/");
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Your name").fill("Playwright Test");
  await page.getByLabel("Email address").fill(testEmail);
  await page.getByLabel("Password").fill("playwright-test-password");
  await page.getByRole("button", { name: "Create your account" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.getByText("A new connection", { exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("Jamie Taylor");
  await page.getByRole("textbox", { name: "Email", exact: true }).fill("jamie@example.test");
  await page.getByLabel("Phone number").fill("+15551234567");
  await page.getByLabel("Family members (optional)").fill("Alex Taylor\nMorgan Taylor");
  await page.getByLabel("Street address").fill("123 Test Street");
  await page.getByLabel("City").fill("Testville");
  await page.getByLabel("State / province / region").fill("Test State");
  await page.getByLabel("Postal code").fill("12345");
  await page.getByRole("button", { name: "Add to your circle" }).click();
  await expect(page.getByRole("heading", { name: "Jamie Taylor" })).toBeVisible();

  await page.getByRole("button", { name: "Create a check link" }).click();
  const shareLink = page.getByLabel("Your share link");
  await expect(shareLink).toBeVisible();
  const visitorPage = await page.context().newPage();
  await visitorPage.goto(await shareLink.inputValue());
  await expect(
    visitorPage.getByRole("heading", { name: "Are you in their contacts?" }),
  ).toBeVisible();

  await visitorPage.getByLabel("Email address (optional)").fill("jamie@example.test");
  await visitorPage.getByRole("button", { name: "Check" }).click();
  await expect(
    visitorPage.getByRole("heading", { name: "We found a match" }),
  ).toBeVisible();
  await expect(
    visitorPage.getByRole("button", { name: "Yes, email me the link" }),
  ).toBeVisible();
  await visitorPage.getByRole("button", { name: "Not now" }).click();

  await visitorPage.getByLabel("Email address (optional)").fill("jamie@example.test");
  await visitorPage.getByRole("button", { name: "Check" }).click();
  await expect(
    visitorPage.getByRole("heading", { name: "We found a match" }),
  ).toBeVisible();
  const accessPagePromise = visitorPage.context().waitForEvent("page");
  await visitorPage.getByRole("button", { name: "Yes, email me the link" }).click();
  const accessPage = await accessPagePromise;
  await expect(accessPage).toHaveURL(/\/contact-check\/confirm$/);
  await accessPage.getByRole("button", { name: "View my contact information" }).click();
  await expect(
    accessPage.getByRole("heading", { name: "Contact information on file" }),
  ).toBeVisible();
  await expect(accessPage.getByText("Jamie Taylor", { exact: true })).toBeVisible();
  await expect(accessPage.getByText("Alex Taylor, Morgan Taylor")).toBeVisible();
  await expect(accessPage.getByText("jamie@example.test")).toBeVisible();
  await accessPage.close();

  await visitorPage.getByLabel("Email address (optional)").fill("not-saved@example.test");
  await visitorPage.getByLabel("Phone number (optional)").fill("5550000000");
  await visitorPage.getByRole("button", { name: "Check" }).click();
  await expect(visitorPage.getByRole("status")).toHaveText(
    "We couldn’t find a matching email address or phone number.",
  );

  await page.getByRole("button", { name: "Revoke link" }).click();
  await visitorPage.getByRole("button", { name: "Check" }).click();
  await expect(visitorPage.getByRole("alert")).toHaveText(
    "This contact-check link is no longer active.",
  );
  await visitorPage.close();
});
