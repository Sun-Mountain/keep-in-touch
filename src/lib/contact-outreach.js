export const MAX_OUTREACH_RECIPIENTS = 25;

export const DEFAULT_OUTREACH_SUBJECT = "Are your contact details up to date?";
export const MAX_OUTREACH_SUBJECT_LENGTH = 200;
export const MAX_OUTREACH_MESSAGE_LENGTH = 5_000;

export const DEFAULT_OUTREACH_MESSAGE = `Hi {{name}},

I'm checking whether I have your current contact information. Is what I have for you still up to date? Let me know if anything has changed.

{{address}}

Thanks!`;

/**
 * @typedef {{
 *   addressLine1: string | null;
 *   addressLine2: string | null;
 *   addressCity: string | null;
 *   addressRegion: string | null;
 *   addressPostalCode: string | null;
 *   addressCountry: string | null;
 * }} OutreachAddress
 */

/**
 * @param {OutreachAddress} contact
 */
export function formatOutreachAddress(contact) {
  const locality = [
    contact.addressCity,
    contact.addressRegion,
    contact.addressPostalCode,
  ]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(", ");

  return [
    contact.addressLine1,
    contact.addressLine2,
    locality,
    contact.addressCountry,
  ]
    .map((line) => line?.trim())
    .filter(Boolean)
    .join("\n");
}

/**
 * @param {string} template
 * @param {string} name
 * @param {OutreachAddress} [contact]
 */
export function renderOutreachTemplate(template, name, contact) {
  const address = contact ? formatOutreachAddress(contact) : "";

  return template.replace(
    /\{\{\s*(name|address)\s*\}\}/gi,
    (placeholder, token) => {
      if (token.toLowerCase() === "name") return name;
      return contact ? address : placeholder;
    },
  );
}

/**
 * @param {string} template
 * @param {string} name
 * @param {OutreachAddress} contact
 */
export function renderOutreachDraftMessage(template, name, contact) {
  const address = formatOutreachAddress(contact);
  const hasAddressPlaceholder = /\{\{\s*address\s*\}\}/i.test(template);
  const message = renderOutreachTemplate(template, name, contact);

  return address && !hasAddressPlaceholder
    ? `${message}\n\nIs this address still correct?\n${address}`
    : message;
}
