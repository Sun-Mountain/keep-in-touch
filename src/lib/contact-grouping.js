/**
 * @typedef {{
 *   addressLine1: string | null;
 *   addressLine2: string | null;
 *   addressCity: string | null;
 *   addressRegion: string | null;
 *   addressPostalCode: string | null;
 *   addressCountry: string | null;
 * }} AddressFields
 */
/**
 * @typedef {Pick<
 *   AddressFields,
 *   "addressLine1" | "addressCity" | "addressRegion" | "addressPostalCode" | "addressCountry"
 * >} MailingAddressEligibilityFields
 */

function normalizeAddressPart(value) {
  return (value ?? "")
    .normalize("NFKC")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

/**
 * @param {MailingAddressEligibilityFields} contact
 */
export function hasMailingAddress(contact) {
  const requiredParts = [contact.addressLine1, contact.addressCity];
  const hasLocationDetail = [
    contact.addressRegion,
    contact.addressPostalCode,
    contact.addressCountry,
  ].some((part) => normalizeAddressPart(part));

  return (
    requiredParts.every((part) => normalizeAddressPart(part)) &&
    hasLocationDetail
  );
}

export const CONTACT_SORT_OPTIONS = [
  { value: "first-asc", label: "First name (A–Z)" },
  { value: "first-desc", label: "First name (Z–A)" },
  { value: "last-asc", label: "Last name (A–Z)" },
  { value: "last-desc", label: "Last name (Z–A)" },
];

/**
 * @typedef {"first-asc" | "first-desc" | "last-asc" | "last-desc"} ContactSortOrder
 */

/**
 * @param {string} value
 * @returns {value is ContactSortOrder}
 */
export function isContactSortOrder(value) {
  return CONTACT_SORT_OPTIONS.some((option) => option.value === value);
}

export const CONTACT_INFO_FILTER_OPTIONS = [
  { value: "all", label: "All contacts" },
  { value: "missing", label: "Important info missing" },
  { value: "email-only", label: "Email only (no phone)" },
  { value: "phone-only", label: "Phone only (no email)" },
  { value: "available", label: "Has email or phone" },
];

/**
 * @typedef {"all" | "missing" | "email-only" | "phone-only" | "available"} ContactInfoFilter
 */

/**
 * @param {string} value
 * @returns {value is ContactInfoFilter}
 */
export function isContactInfoFilter(value) {
  return CONTACT_INFO_FILTER_OPTIONS.some((option) => option.value === value);
}

/**
 * @param {{ email: string | null; phone: string | null }} contact
 */
export function hasMissingContactInfo(contact) {
  return !contact.email && !contact.phone;
}

/**
 * @param {{ email: string | null; phone: string | null }} contact
 * @param {ContactInfoFilter} filter
 */
export function matchesContactInfoFilter(contact, filter) {
  if (filter === "missing") return hasMissingContactInfo(contact);
  if (filter === "email-only") return Boolean(contact.email) && !contact.phone;
  if (filter === "phone-only") return Boolean(contact.phone) && !contact.email;
  if (filter === "available") return Boolean(contact.email || contact.phone);
  return true;
}

/**
 * @template {{ name: string }} T
 * @param {T[]} contacts
 * @param {ContactSortOrder} [sortOrder]
 * @returns {T[]}
 */
export function sortContacts(contacts, sortOrder = "first-asc") {
  const sortByFirstName = sortOrder.startsWith("first");
  const direction = sortOrder.endsWith("desc") ? -1 : 1;
  const collator = new Intl.Collator(undefined, { sensitivity: "base" });

  function getNamePart(name, first) {
    const parts = name.trim().split(/\s+/);
    return first ? (parts[0] ?? "") : (parts.at(-1) ?? "");
  }

  return [...contacts].sort((first, second) => {
    const primaryComparison = collator.compare(
      getNamePart(first.name, sortByFirstName),
      getNamePart(second.name, sortByFirstName),
    );
    const secondaryComparison = collator.compare(
      getNamePart(first.name, !sortByFirstName),
      getNamePart(second.name, !sortByFirstName),
    );
    const fullNameComparison = collator.compare(first.name, second.name);

    return (
      direction *
      (primaryComparison || secondaryComparison || fullNameComparison)
    );
  });
}

/**
 * @template {AddressFields} T
 * @param {T[]} contacts
 * @returns {{ key: string | null; contacts: T[] }[]}
 */
export function groupContactsByAddress(contacts) {
  const groups = [];
  const groupsByAddress = new Map();

  for (const contact of contacts) {
    const key = hasMailingAddress(contact)
      ? JSON.stringify(
          [
            contact.addressLine1,
            contact.addressLine2,
            contact.addressCity,
            contact.addressRegion,
            contact.addressPostalCode,
            contact.addressCountry,
          ].map(normalizeAddressPart),
        )
      : null;

    const existingGroup = key ? groupsByAddress.get(key) : undefined;
    if (existingGroup) {
      existingGroup.contacts.push(contact);
      continue;
    }

    const group = { key, contacts: [contact] };
    groups.push(group);
    if (key) groupsByAddress.set(key, group);
  }

  return groups;
}
