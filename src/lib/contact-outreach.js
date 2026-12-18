import { groupContactsByAddress } from "./contact-grouping.js";

export const MAX_OUTREACH_RECIPIENTS = 25;

export const DEFAULT_OUTREACH_SUBJECT = "Are your contact details up to date?";
export const MAX_OUTREACH_SUBJECT_LENGTH = 200;
export const MAX_OUTREACH_MESSAGE_LENGTH = 5_000;

export const DEFAULT_OUTREACH_MESSAGE = `Hi {{firstName}},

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
 * @param {Array<OutreachAddress & {
 *   id: string;
 *   name: string;
 *   email: string | null;
 *   phone: string | null;
 * }>} contacts
 * @param {"email" | "text"} channel
 */
export function groupOutreachRecipients(contacts, channel) {
  return groupContactsByAddress(contacts).map(({ contacts: group }) => {
    const names = group
      .map((contact) => contact.name.replace(/[\r\n]+/g, " ").trim())
      .filter(Boolean);
    const firstNames = names.map((name) => name.split(/\s+/)[0]);
    const recipients = [];
    const seenRecipients = new Set();
    for (const contact of group) {
      const recipient = (
        channel === "email" ? contact.email : contact.phone
      )?.trim();
      if (!recipient) continue;

      const key = channel === "email" ? recipient.toLowerCase() : recipient;
      if (seenRecipients.has(key)) continue;
      seenRecipients.add(key);
      recipients.push(recipient);
    }

    return {
      contacts: group,
      name:
        names.length > 1
          ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`
          : (names[0] ?? ""),
      firstName:
        firstNames.length > 1
          ? `${firstNames.slice(0, -1).join(", ")} and ${firstNames[firstNames.length - 1]}`
          : (firstNames[0] ?? ""),
      recipients,
      address: group[0],
    };
  });
}

/**
 * @param {string[]} phoneNumbers
 * @param {string} body
 * @param {boolean} useAppleMessagesFormat
 */
export function createSmsDraftHref(
  phoneNumbers,
  body,
  useAppleMessagesFormat,
) {
  const recipients = phoneNumbers
    .map((phone) =>
      encodeURIComponent(phone.trim())
        .replace(/%2B/gi, "+")
        .replace(/%20/g, ""),
    )
    .join(",");
  const encodedBody = encodeURIComponent(body);

  return useAppleMessagesFormat
    ? `sms://open?addresses=${recipients}&body=${encodedBody}`
    : `sms:${recipients}?body=${encodedBody}`;
}

/**
 * @param {string} template
 * @param {string} name
 * @param {OutreachAddress} [contact]
 * @param {string} [firstName]
 */
export function renderOutreachTemplate(template, name, contact, firstName) {
  const address = contact ? formatOutreachAddress(contact) : "";
  const resolvedFirstName =
    firstName ?? name.trim().split(/\s+/)[0] ?? "";

  return template.replace(
    /\{\{\s*(name|firstName|address)\s*\}\}/gi,
    (placeholder, token) => {
      if (token.toLowerCase() === "name") return name;
      if (token.toLowerCase() === "firstname") return resolvedFirstName;
      return contact ? address : placeholder;
    },
  );
}

/**
 * @param {string} template
 * @param {string} name
 * @param {OutreachAddress} contact
 * @param {string} [firstName]
 */
export function renderOutreachDraftMessage(template, name, contact, firstName) {
  const address = formatOutreachAddress(contact);
  const hasAddressPlaceholder = /\{\{\s*address\s*\}\}/i.test(template);
  const message = renderOutreachTemplate(template, name, contact, firstName);

  return address && !hasAddressPlaceholder
    ? `${message}\n\nIs this address still correct?\n${address}`
    : message;
}
