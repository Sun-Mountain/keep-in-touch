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

test("saves, prints, and deletes reusable lists from all or selected contacts", async ({
  page,
}) => {
  testEmail = `mailing-lists-${randomUUID()}@example.test`;
  await page.addInitScript(() => {
    window.print = () => {
      document.documentElement.dataset.printRequested = "true";
    };
  });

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
  for (const [index, name] of ["Jamie Taylor", "Alex Morgan"].entries()) {
    const isOpen = await addContactSummary.evaluate((summary) =>
      summary.parentElement?.hasAttribute("open"),
    );
    if (!isOpen) await addContactSummary.click();
    await page.getByLabel("Name", { exact: true }).fill(name);
    await page.getByRole("textbox", { name: "Email", exact: true }).fill(
      `mailing-contact-${index}@example.test`,
    );
    await page.getByLabel("Street address").fill("123 Test Street");
    await page.getByLabel("City").fill("Testville");
    await page.getByLabel("State / province / region").fill("Test State");
    await page.getByLabel("Postal code").fill("12345");
    await page.getByRole("button", { name: "Add to your circle" }).click();
    await expect(page.getByRole("heading", { name })).toBeVisible();
  }

  const sharedAddressCard = page.locator(".shared-address-card");
  await expect(sharedAddressCard).toBeVisible();
  const dashboardAddressNameEditor = sharedAddressCard.locator(
    ".shared-address-label-editor",
  );
  await expect(
    dashboardAddressNameEditor.getByLabel("Alternative address name"),
  ).toBeHidden();
  await dashboardAddressNameEditor
    .getByRole("button", { name: "Set address name" })
    .click();
  await expect(
    dashboardAddressNameEditor.getByLabel("Alternative address name"),
  ).toBeVisible();
  await dashboardAddressNameEditor
    .getByLabel("Alternative address name")
    .fill("The Taylor-Morgan Household");
  await dashboardAddressNameEditor.getByRole("button", { name: "Save name" }).click();
  await expect(sharedAddressCard.locator(".shared-address-name")).toHaveText(
    "The Taylor-Morgan Household",
  );

  await expect(page.getByRole("region", { name: "Mailing lists" })).toHaveCount(0);
  await page.getByRole("link", { name: "Mailing lists" }).click();
  await expect(page).toHaveURL(/\/dashboard\/mailing-lists$/);
  const listSection = page.getByRole("region", { name: "Mailing lists" });
  const nameSearch = listSection.getByRole("searchbox", {
    name: "Search contacts by name",
  });
  await nameSearch.fill("jamie");
  await expect(
    listSection.getByRole("checkbox", { name: /Alex Morgan/ }),
  ).toHaveCount(0);
  await listSection.getByRole("checkbox", { name: /Jamie Taylor/ }).check();
  await nameSearch.fill("");
  await expect(listSection.getByText("1 selected")).toBeVisible();
  await listSection.getByRole("button", { name: "Select all contacts" }).click();
  await expect(listSection.getByText("2 selected")).toBeVisible();

  await listSection.getByLabel("List name").fill("Holiday cards");
  await listSection.getByRole("button", { name: "Save mailing list" }).click();

  const savedAllList = listSection.locator(".saved-mailing-list").first();
  await expect(savedAllList.locator("summary")).toContainText("Holiday cards");
  await expect(savedAllList.getByText("2 people · 1 address")).toBeVisible();
  await savedAllList.locator("summary").click();
  const printedLabels = savedAllList.locator(".mailing-address-labels");
  await expect(printedLabels).toContainText("The Taylor-Morgan Household");
  await expect(
    savedAllList.getByLabel("Alternative address name"),
  ).toHaveCount(0);
  await expect(printedLabels).not.toContainText("Jamie Taylor");
  await expect(printedLabels).not.toContainText("Alex Morgan");

  const sentCheckbox = savedAllList.getByRole("checkbox", {
    name: /Letter sent for/,
  });
  await expect(sentCheckbox).not.toBeChecked();
  await sentCheckbox.click();
  await expect(sentCheckbox).toBeChecked();
  await savedAllList.getByRole("button", { name: "Print addresses" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-print-requested", "true");

  await page.reload();
  const savedAfterReload = listSection.locator(".saved-mailing-list").first();
  await savedAfterReload.locator("summary").click();
  await expect(
    savedAfterReload.getByRole("checkbox", {
      name: /Letter sent for/,
    }),
  ).toBeChecked();
  await expect(
    savedAfterReload.locator(".mailing-address-labels"),
  ).toContainText("The Taylor-Morgan Household");

  await listSection.getByLabel("List name").fill("Just Jamie");
  await nameSearch.fill("jamie");
  await listSection
    .locator(".mailing-list-builder")
    .getByRole("checkbox", { name: /Jamie Taylor/ })
    .check();
  await listSection.getByRole("button", { name: "Save mailing list" }).click();
  const justJamieList = listSection.locator(".saved-mailing-list").first();
  await expect(justJamieList.locator("summary")).toContainText("Just Jamie");
  await expect(justJamieList.getByText("1 person · 1 address")).toBeVisible();
  await justJamieList.locator("summary").click();
  await justJamieList.getByRole("button", { name: "Delete list" }).click();
  await expect(listSection.locator(".saved-mailing-list")).toHaveCount(1);

  await page.goto("/dashboard");
  const isAddContactOpen = await addContactSummary.evaluate((summary) =>
    summary.parentElement?.hasAttribute("open"),
  );
  if (!isAddContactOpen) await addContactSummary.click();
  await page.getByLabel("Name", { exact: true }).fill("Unlisted Contact");
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(
    "unlisted-contact@example.test",
  );
  await page.getByLabel("Street address").fill("456 Other Street");
  await page.getByLabel("City").fill("Testville");
  await page.getByLabel("State / province / region").fill("");
  await page.getByLabel("Postal code").fill("");
  await page.getByLabel("Country (optional)").fill("New Zealand");
  await page.getByRole("button", { name: "Add to your circle" }).click();
  await expect(page.getByRole("heading", { name: "Unlisted Contact" })).toBeVisible();

  const sharedTagPicker = page
    .locator(".contact-list > .shared-address-card")
    .locator(".address-tag-editor");
  await sharedTagPicker.getByLabel("Filter or create an address tag").fill("Household");
  await sharedTagPicker
    .getByRole("button", { name: 'Create "Household" and add' })
    .click();
  await expect(
    sharedTagPicker.getByRole("list", { name: "Address tags" }),
  ).toContainText("Household");

  await page.goto("/dashboard/mailing-lists");
  await listSection.getByLabel("List name").fill("International addresses");
  await listSection.getByRole("checkbox", { name: /Unlisted Contact/ }).check();
  await listSection.getByRole("button", { name: "Save mailing list" }).click();
  const internationalList = listSection
    .locator(".saved-mailing-list")
    .filter({ hasText: "International addresses" });
  await expect(internationalList.locator("summary")).toContainText(
    "1 person · 1 address",
  );
  await internationalList.locator("summary").click();
  await expect(internationalList.locator(".mailing-address-labels")).toContainText(
    "New Zealand",
  );

  const mailingListTagFilter = page.getByLabel("Filter contacts by tag");
  await mailingListTagFilter.selectOption({ label: "Household" });
  await expect(listSection.locator(".mailing-list-contact-options > li")).toHaveCount(2);
  await expect(listSection.getByRole("checkbox", { name: /Jamie Taylor/ })).toBeVisible();
  await expect(listSection.getByRole("checkbox", { name: /Alex Morgan/ })).toBeVisible();
  await expect(
    listSection
      .locator(".mailing-list-builder")
      .getByRole("checkbox", { name: /Unlisted Contact/ }),
  ).toHaveCount(0);
  await mailingListTagFilter.selectOption({ label: "All tags" });
  await expect(listSection.locator(".mailing-list-contact-options > li")).toHaveCount(3);
});
