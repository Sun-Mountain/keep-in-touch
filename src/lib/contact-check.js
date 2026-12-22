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
 * @param {Array<{ email: string | null; phone: string | null }>} contacts
 * @param {string} email
 * @param {string} phone
 */
export function hasContactCheckMatch(contacts, email, phone) {
  const normalizedEmail = normalizeContactCheckEmail(email);
  const normalizedPhone = normalizeContactCheckPhone(phone);
  return contacts.some(
    (contact) =>
      (normalizedEmail &&
        normalizeContactCheckEmail(contact.email) === normalizedEmail) ||
      (normalizedPhone &&
        normalizeContactCheckPhone(contact.phone) === normalizedPhone),
  );
}
