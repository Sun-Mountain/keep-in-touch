export const MAX_OUTREACH_RECIPIENTS = 25;

export const DEFAULT_OUTREACH_SUBJECT = "Are your contact details up to date?";

export const DEFAULT_OUTREACH_MESSAGE = `Hi {{name}},

I'm checking whether I have your current contact information. Is what I have for you still up to date? Let me know if anything has changed.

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

/** @param {string} template @param {string} name */
export function renderOutreachTemplate(template, name) {
  return template.replace(/\{\{\s*name\s*\}\}/gi, () => name);
}

/**
 * @param {string} template
 * @param {string} name
 * @param {OutreachAddress} contact
 */
export function renderOutreachDraftMessage(template, name, contact) {
  const message = renderOutreachTemplate(template, name);
  const address = formatOutreachAddress(contact);
  return address
    ? `${message}\n\nIs this address still correct?\n${address}`
    : message;
}
