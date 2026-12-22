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

test("prepares personal email and text drafts and combines shared-address contacts", async ({
  page,
}) => {
  testEmail = `outreach-${randomUUID()}@example.test`;

  await page.goto("/");
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Your name").fill("Playwright Test");
  await page.getByLabel("Email address").fill(testEmail);
  await page.getByLabel("Password").fill("playwright-test-password");
  await page.getByRole("button", { name: "Create your account" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(
    page.getByRole("heading", { name: "Check in with your contacts" }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/dashboard\/settings$/);
  await expect(
    page.getByLabel("Proton custom-domain email address"),
  ).toBeVisible();
  await expect(page.getByLabel("Proton SMTP token")).toHaveAttribute("type", "password");
  await expect(page.getByLabel("Google OAuth client ID")).toBeVisible();
  await expect(page.getByLabel("Google OAuth client secret")).toHaveAttribute(
    "type",
    "password",
  );
  await expect(page.getByRole("heading", { name: "Phone SMS" })).toBeVisible();
  await expect(page.getByText(/your device’s messaging app/)).toBeVisible();
  await page.getByRole("link", { name: "Your circle" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.getByText("A new connection", { exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("Jamie Taylor");
  await page.getByRole("textbox", { name: "Email", exact: true }).fill("jamie@example.test");
  await page.getByLabel("Phone number").fill("+15551234567");
  await page.getByLabel("Street address").fill("123 Test Street");
  await page.getByLabel("City").fill("Testville");
  await page.getByLabel("State / province / region").fill("Test State");
  await page.getByLabel("Postal code").fill("12345");
  await page.getByRole("button", { name: "Add to your circle" }).click();
  await expect(page.getByRole("heading", { name: "Jamie Taylor" })).toBeVisible();
  await page.getByRole("link", { name: "Email and text" }).click();
  await expect(page).toHaveURL(/\/dashboard\/outreach$/);

  await page.getByRole("checkbox", { name: "Select Jamie Taylor" }).check();
  const previewBody = await page.locator(".outreach-preview p").textContent();
  const expectedDefaultBody = `Hi Jamie,

I'm checking whether I have your current contact information. Is what I have for you still up to date? Let me know if anything has changed.

123 Test Street
Testville, Test State, 12345

Thanks!`;
  expect(previewBody).toBe(expectedDefaultBody);
  await page.getByRole("button", { name: "Prepare email drafts" }).click();
  const emailDraft = page.getByRole("link", {
    name: "Open email draft for Jamie Taylor",
  });
  await expect(emailDraft).toHaveAttribute("href", /^mailto:/);
  const emailHref = await emailDraft.getAttribute("href");
  expect(emailHref).not.toContain("+");
  const emailDraftBody = new URLSearchParams(
    (emailHref ?? "").split("?")[1],
  ).get("body");
  expect(emailDraftBody).toBe(expectedDefaultBody);
  await page.locator(".outreach-field textarea").fill(
    "Hi {{name}},\n\nPlease check:\n{{address}}\n\nThanks!",
  );
  const customEmailHref = await emailDraft.getAttribute("href");
  const customEmailBody = new URLSearchParams(
    (customEmailHref ?? "").split("?")[1],
  ).get("body");
  expect(customEmailBody).toBe(
    "Hi Jamie Taylor,\n\nPlease check:\n123 Test Street\nTestville, Test State, 12345\n\nThanks!",
  );
  await page.getByLabel("Subject").fill("Checking in with {{name}}");
  await expect(page.getByRole("status")).toHaveText("Personal defaults saved.");
  const savedEmailHref = await emailDraft.getAttribute("href");
  expect(
    new URLSearchParams((savedEmailHref ?? "").split("?")[1]).get("subject"),
  ).toBe("Checking in with Jamie Taylor");

  const client = new Client({
    connectionString: process.env.PLAYWRIGHT_DATABASE_URL,
  });
  await client.connect();
  try {
    const { rows } = await client.query(
      'SELECT id FROM "User" WHERE email = $1',
      [testEmail],
    );
    if (!rows[0]) throw new Error("Playwright user was not found.");
    await client.query(
      `INSERT INTO "ProtonConnection"
        ("id", "userId", "email", "encryptedSmtpToken", "updatedAt")
       VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)`,
      [randomUUID(), rows[0].id, "sender@example.test", "test-token"],
    );
  } finally {
    await client.end();
  }
  await page.reload();
  await expect(
    page.getByRole("radio", { name: "Send through Proton Mail SMTP" }),
  ).toBeVisible();
  await expect(page.locator(".outreach-field input")).toHaveValue(
    "Checking in with {{name}}",
  );
  await expect(page.locator(".outreach-field textarea")).toHaveValue(
    "Hi {{name}},\n\nPlease check:\n{{address}}\n\nThanks!",
  );
  await page.getByRole("radio", { name: "Send through Proton Mail SMTP" }).check();
  await page.getByRole("checkbox", { name: "Select Jamie Taylor" }).check();
  await page.getByRole("button", { name: "Review 1 email" }).click();
  await expect(
    page.getByText(/One email will be sent to each selected address group from sender@example\.test using Proton SMTP/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Edit selection or message" }).click();
  await page.getByRole("radio", { name: "Open drafts in my email app" }).check();
  await page.getByRole("button", { name: "Prepare email drafts" }).click();

  await page.getByRole("radio", { name: "Text" }).check();
  await page.getByRole("checkbox", { name: "Select Jamie Taylor" }).check();
  await page.getByRole("button", { name: "Prepare text drafts" }).click();
  await expect(
    page.getByRole("link", { name: "Open text draft for Jamie Taylor" }),
  ).toHaveAttribute("href", /^sms:/);
  const textDraftHref = await page
    .getByRole("link", { name: "Open text draft for Jamie Taylor" })
    .getAttribute("href");
  const textDraftBody = new URLSearchParams(
    (textDraftHref ?? "").split("?")[1],
  ).get("body");
  expect(textDraftBody).toContain(
    "123 Test Street\nTestville, Test State, 12345",
  );
  expect(textDraftBody).not.toContain("Is this address still correct?");

  await page.goto("/dashboard");
  const addSharedContactSummary = page
    .locator("details.add-contact-panel")
    .filter({ hasText: "A new connection" })
    .locator("summary");
  const isSharedContactPanelOpen = await addSharedContactSummary.evaluate((summary) =>
    summary.parentElement?.hasAttribute("open"),
  );
  if (!isSharedContactPanelOpen) await addSharedContactSummary.click();
  await page.getByLabel("Name", { exact: true }).fill("Alex Taylor");
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(
    "alex@example.test",
  );
  await page.getByLabel("Phone number").fill("+15559876543");
  await page.getByLabel("Street address").fill("123 Test Street");
  await page.getByLabel("City").fill("Testville");
  await page.getByLabel("State / province / region").fill("Test State");
  await page.getByLabel("Postal code").fill("12345");
  await page.getByRole("button", { name: "Add to your circle" }).click();
  await expect(page.getByRole("heading", { name: "Alex Taylor" })).toBeVisible();

  await page.getByRole("link", { name: "Email and text" }).click();
  await page.getByRole("checkbox", { name: "Select Jamie Taylor" }).check();
  await page.getByRole("checkbox", { name: "Select Alex Taylor" }).check();
  await page.getByRole("button", { name: "Prepare email drafts" }).click();
  await expect(page.locator(".outreach-draft-list > li")).toHaveCount(1);
  const sharedEmailDraft = page.getByRole("link", {
    name: "Open email draft for Alex Taylor and Jamie Taylor",
  });
  const sharedEmailHref = await sharedEmailDraft.getAttribute("href");
  expect(
    decodeURIComponent((sharedEmailHref ?? "").slice("mailto:".length).split("?")[0]),
  ).toBe("alex@example.test,jamie@example.test");
  const sharedEmailBody = new URLSearchParams(
    (sharedEmailHref ?? "").split("?")[1],
  ).get("body");
  expect(sharedEmailBody).toContain("Hi Alex Taylor and Jamie Taylor,");

  await page.getByRole("radio", { name: "Send through Proton Mail SMTP" }).check();
  await page.getByRole("button", { name: "Review 1 email" }).click();
  await expect(
    page.getByText(
      "Alex Taylor and Jamie Taylor — alex@example.test, jamie@example.test",
    ),
  ).toBeVisible();
  await expect(
    page.locator('.outreach-review form input[name="contactId"]'),
  ).toHaveCount(2);
  await page.getByRole("button", { name: "Edit selection or message" }).click();
  await page.getByRole("radio", { name: "Open drafts in my email app" }).check();

  await page.getByRole("radio", { name: "Text" }).check();
  await page.getByRole("checkbox", { name: "Select Jamie Taylor" }).check();
  await page.getByRole("checkbox", { name: "Select Alex Taylor" }).check();
  await page.getByRole("button", { name: "Prepare text drafts" }).click();
  await expect(page.locator(".outreach-draft-list > li")).toHaveCount(1);
  const sharedTextHref = await page
    .getByRole("link", {
      name: "Open text draft for Alex Taylor and Jamie Taylor",
    })
    .getAttribute("href");
  const isAppleMessagesPlatform = await page.evaluate(() =>
    /(Macintosh|Mac OS X|iPhone|iPad|iPod)/.test(navigator.userAgent),
  );
  expect(sharedTextHref).toMatch(
    isAppleMessagesPlatform
      ? /^sms:\/\/open\?addresses=\+15559876543,\+15551234567&body=/
      : /^sms:\+15559876543,\+15551234567\?body=/,
  );
  const sharedTextBody = new URLSearchParams(
    (sharedTextHref ?? "").split("?")[1],
  ).get("body");
  expect(sharedTextBody).toContain("Hi Alex Taylor and Jamie Taylor,");

  await page.goto("/dashboard");
  const addContactSummary = page
    .locator("details.add-contact-panel")
    .filter({ hasText: "A new connection" })
    .locator("summary");
  const isAddContactOpen = await addContactSummary.evaluate((summary) =>
    summary.parentElement?.hasAttribute("open"),
  );
  if (!isAddContactOpen) await addContactSummary.click();
  await page.getByLabel("Name", { exact: true }).fill("Unfiltered Contact");
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(
    "unfiltered@example.test",
  );
  await page.getByLabel("Phone number").fill("+15557654321");
  await page.getByLabel("Street address").fill("456 Other Street");
  await page.getByLabel("City").fill("Testville");
  await page.getByLabel("State / province / region").fill("Test State");
  await page.getByLabel("Postal code").fill("12345");
  await page.getByRole("button", { name: "Add to your circle" }).click();
  await expect(page.getByRole("heading", { name: "Unfiltered Contact" })).toBeVisible();

  const jamieAddressTagPicker = page
    .locator(".contact-list > .contact-card")
    .filter({ hasText: "Jamie Taylor" })
    .locator(".address-tag-editor");
  await jamieAddressTagPicker
    .getByLabel("Filter or create an address tag")
    .fill("Draft group");
  await jamieAddressTagPicker
    .getByRole("button", { name: 'Create "Draft group" and add' })
    .click();
  await expect(
    jamieAddressTagPicker.getByRole("list", { name: "Address tags" }),
  ).toContainText("Draft group");

  await page.goto("/dashboard/outreach");
  await page.getByLabel("Filter by tag").selectOption({ label: "Draft group" });
  await expect(page.locator(".outreach-contact-list > li")).toHaveCount(2);
  await expect(
    page.getByRole("checkbox", { name: "Select Jamie Taylor" }),
  ).toBeVisible();
  await expect(
    page.getByRole("checkbox", { name: "Select Alex Taylor" }),
  ).toBeVisible();
  await expect(
    page.getByRole("checkbox", { name: "Select Unfiltered Contact" }),
  ).toHaveCount(0);
});
