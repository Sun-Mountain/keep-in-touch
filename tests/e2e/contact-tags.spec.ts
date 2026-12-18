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

test("creates, deletes, adds, and removes address tags", async ({ page }) => {
  testEmail = `contact-tags-${randomUUID()}@example.test`;

  await page.goto("/");
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Your name").fill("Playwright Test");
  await page.getByLabel("Email address").fill(testEmail);
  await page.getByLabel("Password").fill("playwright-test-password");
  await page.getByRole("button", { name: "Create your account" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  const addContactSummary = page
    .locator("details.add-contact-panel")
    .filter({ hasText: "A new connection" })
    .locator("summary");
  for (const [index, name] of [
    "Playwright Contact",
    "Second Playwright Contact",
  ].entries()) {
    const isOpen = await addContactSummary.evaluate((summary) =>
      summary.parentElement?.hasAttribute("open"),
    );
    if (!isOpen) await addContactSummary.click();
    await page.getByLabel("Name", { exact: true }).fill(name);
    await page.getByRole("textbox", { name: "Email", exact: true }).fill(
      `contact-${index}@example.test`,
    );
    await page.getByLabel("Street address").fill("123 Test Street");
    await page.getByLabel("City").fill("Testville");
    await page.getByLabel("State / province / region").fill("Test State");
    await page.getByLabel("Postal code").fill("12345");
    await page.getByRole("button", { name: "Add to your circle" }).click();
    await expect(page.getByRole("heading", { name })).toBeVisible();
  }

  const tagManager = page.locator(".contact-tag-manager");
  await tagManager.getByLabel("Tag name").fill("Family");
  await tagManager.getByRole("button", { name: "Create tag" }).click();
  await expect(tagManager.getByRole("list", { name: "Created tags" })).toContainText(
    "Family",
  );
  await tagManager.getByLabel("Tag name").fill("Friends");
  await tagManager.getByRole("button", { name: "Create tag" }).click();

  const addressCard = page.locator(".contact-list > .shared-address-card");
  await expect(addressCard).toHaveCount(1);
  const contactIds = await addressCard
    .locator(".shared-contact-person input[name=id]")
    .evaluateAll((inputs) =>
      inputs.map((input) => (input as HTMLInputElement).value),
    );
  const client = new Client({
    connectionString: process.env.PLAYWRIGHT_DATABASE_URL,
  });
  await client.connect();
  try {
    const tagResult = await client.query(
      'SELECT id FROM "Tag" WHERE "userId" = (SELECT id FROM "User" WHERE email = $1) AND "normalizedName" = $2',
      [testEmail, "family"],
    );
    await client.query(
      'INSERT INTO "ContactTag" ("contactId", "tagId") VALUES ($1, $2)',
      [contactIds[0], tagResult.rows[0].id],
    );
  } finally {
    await client.end();
  }
  await page.reload();
  const refreshedAddressCard = page.locator(".contact-list > .shared-address-card");
  await expect(refreshedAddressCard.locator(".address-tag-editor")).toContainText(
    "Family",
  );

  const addressTagEditor = refreshedAddressCard.locator(".address-tag-editor");
  await expect(refreshedAddressCard.locator(".shared-contact-people .address-tag-editor"))
    .toHaveCount(0);
  const addressTags = addressTagEditor.getByRole("list", {
    name: "Address tags",
  });
  await expect(addressTags).toContainText("Family");

  const tagSearch = addressTagEditor.getByLabel("Filter or create an address tag");
  const tagOptions = addressTagEditor.getByRole("list", {
    name: "Matching tags",
  });
  await expect(tagOptions).toBeHidden();
  await tagSearch.focus();
  await expect(tagOptions).toBeVisible();
  await tagSearch.fill("friend");
  await expect(addressTagEditor.getByRole("button", { name: "Add Friends" })).toBeVisible();
  await expect(addressTagEditor.getByRole("button", { name: "Add Family" })).toHaveCount(0);
  await addressTagEditor.getByRole("button", { name: "Add Friends" }).click();
  await expect(addressTags).toContainText("Friends");

  await addressTags
    .getByRole("button", { name: "Remove Family tag from this address" })
    .click();
  await expect(addressTags).not.toContainText("Family");

  await tagSearch.fill("Neighbors");
  await addressTagEditor
    .getByRole("button", { name: 'Create "Neighbors" and add' })
    .click();
  await expect(addressTags).toContainText("Neighbors");
  await expect(tagManager.getByRole("list", { name: "Created tags" })).toContainText(
    "Neighbors",
  );

  const isAddContactOpen = await addContactSummary.evaluate((summary) =>
    summary.parentElement?.hasAttribute("open"),
  );
  if (!isAddContactOpen) await addContactSummary.click();
  await page.getByLabel("Name", { exact: true }).fill("Different Address Contact");
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(
    "different-address@example.test",
  );
  await page.getByLabel("Street address").fill("456 Other Street");
  await page.getByLabel("City").fill("Testville");
  await page.getByLabel("State / province / region").fill("Test State");
  await page.getByLabel("Postal code").fill("12345");
  await page.getByRole("button", { name: "Add to your circle" }).click();
  await expect(page.getByRole("heading", { name: "Different Address Contact" })).toBeVisible();
  await expect(page.locator(".contact-list h3")).toHaveText([
    "Different Address Contact",
    "Playwright Contact",
    "Second Playwright Contact",
  ]);
  const infoFilter = page.getByLabel("Filter by contact info");
  await infoFilter.selectOption("missing");
  await page.getByRole("button", { name: "Apply filter" }).click();
  await expect(page.locator(".contacts-heading > span")).toHaveText("0");
  await expect(
    page.getByText("No contacts are missing an email address and phone number."),
  ).toBeVisible();
  await infoFilter.selectOption("email-only");
  await page.getByRole("button", { name: "Apply filter" }).click();
  await expect(page.locator(".contacts-heading > span")).toHaveText("3");
  await infoFilter.selectOption("phone-only");
  await page.getByRole("button", { name: "Apply filter" }).click();
  await expect(page.locator(".contacts-heading > span")).toHaveText("0");
  await expect(page.getByText("No contacts have only a phone number.")).toBeVisible();
  await infoFilter.selectOption("all");
  await page.getByRole("button", { name: "Apply filter" }).click();
  await expect(page.locator(".contacts-heading > span")).toHaveText("3");

  const tagFilter = page.locator("#contact-tag-filter");
  await tagFilter.selectOption({ label: "Neighbors" });
  await page.getByRole("button", { name: "Apply filter" }).click();
  await expect(page.locator(".contacts-heading > span")).toHaveText("2");
  await expect(page.locator(".contact-list > .shared-address-card")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Different Address Contact" })).toHaveCount(0);
  await tagFilter.selectOption({ label: "All contacts" });
  await page.getByRole("button", { name: "Apply filter" }).click();
  await expect(page.locator(".contacts-heading > span")).toHaveText("3");
  await expect(page.getByRole("heading", { name: "Different Address Contact" })).toBeVisible();

  const nameFilter = page.getByLabel("Filter contacts by name");
  const sortFilter = page.getByLabel("Sort contacts by");
  await expect(sortFilter).toHaveValue("first-asc");
  await sortFilter.selectOption("last-desc");
  await page.getByRole("button", { name: "Apply filter" }).click();
  await expect(page.locator(".contact-list h3")).toHaveText([
    "Second Playwright Contact",
    "Playwright Contact",
    "Different Address Contact",
  ]);
  await sortFilter.selectOption("first-asc");
  await page.getByRole("button", { name: "Apply filter" }).click();
  await expect(page.locator(".contact-list h3")).toHaveText([
    "Different Address Contact",
    "Playwright Contact",
    "Second Playwright Contact",
  ]);
  await nameFilter.fill("  sEcOnD  ");
  await page.getByRole("button", { name: "Apply filter" }).click();
  await expect(page.locator(".contacts-heading > span")).toHaveText("1");
  await expect(page.getByRole("heading", { name: "Second Playwright Contact" })).toBeVisible();
  await expect(
    page.getByRole("heading", { exact: true, name: "Playwright Contact" }),
  ).toHaveCount(0);
  await nameFilter.fill("");
  await page.getByRole("button", { name: "Apply filter" }).click();
  await expect(page.locator(".contacts-heading > span")).toHaveText("3");

  await tagManager.getByLabel("Tag name").fill("Selected");
  await tagManager.getByRole("button", { name: "Create tag" }).click();
  await expect(tagManager.getByRole("list", { name: "Created tags" })).toContainText(
    "Selected",
  );
  const bulkTagSummary = page.locator(".bulk-address-tag-editor > summary");
  const isBulkTagEditorOpen = await bulkTagSummary.evaluate((summary) =>
    summary.parentElement?.hasAttribute("open"),
  );
  if (!isBulkTagEditorOpen) await bulkTagSummary.click();
  const bulkTagEditor = page.locator(".bulk-address-tag-editor");
  const firstContactCheckbox = bulkTagEditor.getByLabel("Select Playwright Contact");
  const secondContactCheckbox = bulkTagEditor.getByLabel("Select Second Playwright Contact");
  const otherAddressCheckbox = bulkTagEditor.getByLabel("Select Different Address Contact");
  const bulkTagSelect = bulkTagEditor.getByLabel("Tag");
  await bulkTagSelect.selectOption({ label: "Neighbors" });
  await expect(firstContactCheckbox).toBeChecked();
  await expect(secondContactCheckbox).toBeChecked();
  await expect(otherAddressCheckbox).not.toBeChecked();
  await bulkTagSelect.selectOption({ label: "Selected" });
  await expect(firstContactCheckbox).not.toBeChecked();
  await expect(secondContactCheckbox).not.toBeChecked();
  await expect(otherAddressCheckbox).not.toBeChecked();
  await firstContactCheckbox.check();
  await expect(firstContactCheckbox).toBeChecked();
  await expect(secondContactCheckbox).toBeChecked();
  await otherAddressCheckbox.check();
  await expect(otherAddressCheckbox).toBeChecked();
  const selectedTagChips = page
    .locator(".contact-tag-chips > li")
    .filter({ hasText: "Selected" });
  await expect(selectedTagChips).toHaveCount(2);

  await expect(firstContactCheckbox).toBeChecked();
  await expect(secondContactCheckbox).toBeChecked();
  await expect(otherAddressCheckbox).toBeChecked();
  await firstContactCheckbox.uncheck();
  await expect(firstContactCheckbox).not.toBeChecked();
  await expect(secondContactCheckbox).not.toBeChecked();
  await expect(otherAddressCheckbox).toBeChecked();
  await otherAddressCheckbox.uncheck();
  await expect(otherAddressCheckbox).not.toBeChecked();
  await expect(selectedTagChips).toHaveCount(0);

  await tagManager.getByRole("button", { name: "Delete tag Selected" }).click();
  await tagManager.getByRole("button", { name: "Delete tag Friends" }).click();
  await expect(addressTags).not.toContainText("Friends");
  await tagManager.getByRole("button", { name: "Delete tag Neighbors" }).click();
  await expect(addressTagEditor.getByText("No tags")).toBeVisible();
  await tagManager.getByRole("button", { name: "Delete tag Family" }).click();
  await expect(tagManager.getByRole("list", { name: "Created tags" })).toHaveCount(0);
});
