/**
 * @param {string | null | undefined} value
 */
export function normalizeContactCheckEmail(value) {
  return value?.normalize("NFKC").trim().toLowerCase() ?? "";
}

/**
 * @param {string | null | undefined} value
 */
export function normalizeContactCheckPhone(value) {
  return value?.replace(/\D/g, "") ?? "";
}

/**
 * @template { { email: string | null; phone: string | null } } T
 * @param {T[]} contacts
 * @param {string} email
 * @param {string} phone
 * @returns {T[]}
 */
export function getContactCheckMatches(contacts, email, phone) {
  const normalizedEmail = normalizeContactCheckEmail(email);
  const normalizedPhone = normalizeContactCheckPhone(phone);
  return contacts.filter(
    (contact) =>
      (normalizedEmail &&
        normalizeContactCheckEmail(contact.email) === normalizedEmail) ||
      (normalizedPhone &&
        normalizeContactCheckPhone(contact.phone) === normalizedPhone),
  );
}

/**
 * @param {Array<{ email: string | null; phone: string | null }>} contacts
 * @param {string} email
 * @param {string} phone
 */
export function hasContactCheckMatch(contacts, email, phone) {
  return getContactCheckMatches(contacts, email, phone).length > 0;
}
