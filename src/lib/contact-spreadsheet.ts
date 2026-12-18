import ExcelJS from "exceljs";
import type { CellValue } from "exceljs";
import { Readable } from "node:stream";

export const MAX_CONTACT_IMPORT_BYTES = 4 * 1024 * 1024;
export const MAX_CONTACT_IMPORT_ROWS = 5_000;

export type ContactImportState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | {
      status: "complete";
      imported: number;
      skipped: number;
      issues: string[];
      additionalIssues: number;
      warnings: string[];
      additionalWarnings: number;
      pendingUpdates: ContactImportUpdate[];
    };

export type SpreadsheetContactRow = {
  rowNumber: number;
  name: string;
  email: string;
  phone: string;
  birthday: string;
  familyMembers: string;
  addressLine1: string;
  addressLine2: string;
  addressCity: string;
  addressRegion: string;
  addressPostalCode: string;
  addressCountry: string;
  company: string;
  notes: string;
};

export type ContactInputValues = Omit<SpreadsheetContactRow, "rowNumber">;

export type ContactMatchCandidate = {
  id: string;
  description: string;
  expectedUpdatedAt: string;
};

export type ContactImportUpdate = {
  rowNumber: number;
  contact: ContactInputValues;
  candidates: ContactMatchCandidate[];
};

type ContactField = Exclude<keyof SpreadsheetContactRow, "rowNumber">;

const CONTACT_FIELDS: ContactField[] = [
  "name",
  "email",
  "phone",
  "birthday",
  "familyMembers",
  "addressLine1",
  "addressLine2",
  "addressCity",
  "addressRegion",
  "addressPostalCode",
  "addressCountry",
  "company",
  "notes",
];

const HEADER_ALIASES: Record<ContactField, string[]> = {
  name: ["name", "fullname", "contactname"],
  email: ["email", "emailaddress"],
  phone: ["phone", "phonenumber", "mobile"],
  birthday: ["birthday", "birthdate"],
  familyMembers: ["familymembers", "familymembernames", "family"],
  addressLine1: ["addressline1", "streetaddress", "street"],
  addressLine2: ["addressline2", "apartment", "suite"],
  addressCity: ["addresscity", "city"],
  addressRegion: ["addressregion", "state", "province", "stateprovince", "region"],
  addressPostalCode: ["addresspostalcode", "postalcode", "zipcode", "zip"],
  addressCountry: ["addresscountry", "country"],
  company: ["company", "organization"],
  notes: ["notes"],
};

const COUNTRY_ALIASES = new Map([
  ["the netherlands", "The Netherlands"],
  ["netherlands", "The Netherlands"],
  ["nl", "The Netherlands"],
  ["new zealand", "New Zealand"],
  ["nz", "New Zealand"],
  ["united states of america", "United States"],
  ["united states", "United States"],
  ["usa", "United States"],
  ["us", "United States"],
  ["united kingdom", "United Kingdom"],
  ["great britain", "United Kingdom"],
  ["uk", "United Kingdom"],
  ["canada", "Canada"],
  ["australia", "Australia"],
  ["ireland", "Ireland"],
  ["france", "France"],
  ["germany", "Germany"],
  ["belgium", "Belgium"],
  ["switzerland", "Switzerland"],
  ["austria", "Austria"],
  ["spain", "Spain"],
  ["portugal", "Portugal"],
  ["italy", "Italy"],
  ["denmark", "Denmark"],
  ["sweden", "Sweden"],
  ["norway", "Norway"],
  ["finland", "Finland"],
  ["poland", "Poland"],
  ["greece", "Greece"],
  ["japan", "Japan"],
  ["china", "China"],
  ["india", "India"],
  ["singapore", "Singapore"],
  ["south korea", "South Korea"],
  ["taiwan", "Taiwan"],
  ["thailand", "Thailand"],
  ["malaysia", "Malaysia"],
  ["indonesia", "Indonesia"],
  ["philippines", "Philippines"],
  ["vietnam", "Vietnam"],
  ["brazil", "Brazil"],
  ["mexico", "Mexico"],
  ["argentina", "Argentina"],
  ["chile", "Chile"],
  ["south africa", "South Africa"],
  ["united arab emirates", "United Arab Emirates"],
  ["israel", "Israel"],
  ["turkey", "Türkiye"],
  ["türkiye", "Türkiye"],
]);
const COUNTRY_ALIASES_LONGEST_FIRST = [...COUNTRY_ALIASES].sort(
  ([left], [right]) => right.length - left.length,
);
const POSTAL_CODE_PATTERNS = [
  /\b[A-Z]\d[A-Z][ -]?\d[A-Z]\d\b/i,
  /\b(?:GIR\s?0AA|[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2})\b/i,
  /\b[1-9]\d{3}\s?[A-Z]{2}\b/i,
  /\b\d{5}(?:-\d{4})?\b/,
  /\b\d{4,6}\b/,
];
const REGION_CODES = new Set(
  "AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY AB BC MB NB NL NS NT NU ON PE QC SK YT ACT NSW QLD SA TAS VIC WA".split(
    " ",
  ),
);
const POSTAL_CODES_BEFORE_CITY = new Set([
  "the netherlands",
  "belgium",
  "france",
  "germany",
  "switzerland",
  "austria",
  "spain",
  "portugal",
  "italy",
  "japan",
  "china",
  "india",
]);

export class ContactImportInputError extends Error {}

function normalizeHeader(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function normalizePlace(value: string) {
  return value
    .normalize("NFKC")
    .replace(/[.,]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function findPostalCode(value: string) {
  for (const pattern of POSTAL_CODE_PATTERNS) {
    const match = pattern.exec(value);
    if (match && match.index !== undefined) {
      return {
        code: match[0],
        before: value.slice(0, match.index).trim(),
        after: value.slice(match.index + match[0].length).trim(),
      };
    }
  }
  return null;
}

function isPostalCode(value: string) {
  return POSTAL_CODE_PATTERNS.some((pattern) => {
    const anchored = new RegExp(`^(?:${pattern.source})$`, pattern.flags);
    return anchored.test(value.trim());
  });
}

function findCountry(value: string) {
  return COUNTRY_ALIASES.get(normalizePlace(value)) ?? "";
}

function countryWithPostalCode(value: string) {
  const normalizedValue = value.replace(/[.]/g, "");
  for (const [alias, country] of COUNTRY_ALIASES_LONGEST_FIRST) {
    const match = normalizedValue.match(new RegExp(`^${alias}\\s+(.+)$`, "i"));
    if (match && isPostalCode(match[1])) {
      return { country, postalCode: match[1] };
    }
  }
  return null;
}

function splitRegion(value: string) {
  const text = value.trim();
  if (!text) return null;
  const lastWord = text.split(/\s+/).at(-1) ?? "";
  if (lastWord === lastWord.toUpperCase() && REGION_CODES.has(lastWord)) {
    return {
      city: text.slice(0, text.length - lastWord.length).trim(),
      region: lastWord,
    };
  }
  if (REGION_CODES.has(text.toUpperCase())) return { city: "", region: text };
  return null;
}

function splitEmbeddedAddress(
  address: Pick<
    SpreadsheetContactRow,
    | "addressLine1"
    | "addressLine2"
    | "addressCity"
    | "addressRegion"
    | "addressPostalCode"
    | "addressCountry"
  >,
) {
  const parts = address.addressLine1
    .split(/[,\n;]/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length < 2) return address;

  let inferredCountry = "";
  const lastPart = parts.at(-1) ?? "";
  inferredCountry = findCountry(lastPart);
  if (inferredCountry) {
    parts.pop();
  } else {
    const countryPostal = countryWithPostalCode(lastPart);
    if (countryPostal) {
      inferredCountry = countryPostal.country;
      parts[parts.length - 1] = countryPostal.postalCode;
    }
  }

  const country = address.addressCountry || inferredCountry;
  let postalIndex = -1;
  let postal = null;
  for (let index = parts.length - 1; index >= Math.max(0, parts.length - 3); index -= 1) {
    const candidate = findPostalCode(parts[index]);
    if (candidate) {
      postal = candidate;
      postalIndex = index;
      break;
    }
  }

  let city = "";
  let cityIndex = -1;
  let region = "";
  let regionIndex = -1;

  if (postal) {
    const regionInPrefix = splitRegion(postal.before);
    if (postal.after) {
      city = postal.after;
      cityIndex = postalIndex;
      if (regionInPrefix) {
        region = regionInPrefix.region;
        regionIndex = postalIndex;
        if (regionInPrefix.city) city = regionInPrefix.city;
      }
    } else if (postal.before) {
      if (regionInPrefix) {
        region = regionInPrefix.region;
        regionIndex = postalIndex;
        if (regionInPrefix.city) {
          city = regionInPrefix.city;
          cityIndex = postalIndex;
        }
      } else {
        city = postal.before;
        cityIndex = postalIndex;
      }
    }

    if (cityIndex < 0 && country && POSTAL_CODES_BEFORE_CITY.has(normalizePlace(country))) {
      cityIndex = postalIndex + 1;
      city = parts[cityIndex] ?? "";
    }

    if (cityIndex < 0) {
      const previous = parts[postalIndex - 1] ?? "";
      const previousRegion = splitRegion(previous);
      if (previousRegion && !previousRegion.city && postalIndex > 1) {
        region = previousRegion.region;
        regionIndex = postalIndex - 1;
        cityIndex = postalIndex - 2;
        city = parts[cityIndex] ?? "";
      } else if (previousRegion?.city) {
        city = previousRegion.city;
        region = previousRegion.region;
        regionIndex = postalIndex - 1;
        cityIndex = postalIndex - 1;
      } else if (postalIndex > 0) {
        cityIndex = postalIndex - 1;
        city = previous;
      } else {
        cityIndex = postalIndex + 1;
        city = parts[cityIndex] ?? "";
      }
    } else if (!region && cityIndex > 0) {
      const previousRegion = splitRegion(parts[cityIndex - 1]);
      if (previousRegion && !previousRegion.city) {
        region = previousRegion.region;
        regionIndex = cityIndex - 1;
      }
    }
  } else if (country) {
    const existingCityIndex = parts.findIndex(
      (part) => normalizePlace(part) === normalizePlace(address.addressCity),
    );
    if (address.addressCity && existingCityIndex >= 0) {
      city = parts[existingCityIndex];
      cityIndex = existingCityIndex;
    } else if (!address.addressCity && parts.length > 1) {
      const lastIndex = parts.length - 1;
      const trailingRegion = splitRegion(parts[lastIndex]);
      if (trailingRegion && !trailingRegion.city && lastIndex > 0) {
        region = trailingRegion.region;
        regionIndex = lastIndex;
        cityIndex = lastIndex - 1;
        city = parts[cityIndex];
      } else if (trailingRegion?.city) {
        region = trailingRegion.region;
        regionIndex = lastIndex;
        cityIndex = lastIndex;
        city = trailingRegion.city;
      } else {
        cityIndex = lastIndex;
        city = parts[lastIndex];
      }
    }
  }

  if (
    cityIndex < 0 ||
    (!city && !address.addressCity) ||
    (!country && !postal && !region)
  ) {
    return address;
  }

  const streetParts = parts
    .slice(0, cityIndex)
    .filter((_, index) => index !== regionIndex && index !== postalIndex);
  if (streetParts.length === 0) return address;

  const unitPattern = /^(?:apt(?:artment)?|suite|ste|unit|flat|floor|room|#)\b/i;
  const unitIndex = streetParts.findIndex((part) => unitPattern.test(part));
  const line1Index =
    unitIndex === 0 && streetParts.length > 1 ? 1 : 0;
  const inferredLine1 = streetParts[line1Index];
  const inferredLine2 = streetParts
    .filter((_, index) => index !== line1Index)
    .join(", ");

  return {
    addressLine1: inferredLine1 || address.addressLine1,
    addressLine2: address.addressLine2 || inferredLine2,
    addressCity: address.addressCity || city,
    addressRegion: address.addressRegion || region,
    addressPostalCode: address.addressPostalCode || postal?.code || "",
    addressCountry: address.addressCountry || inferredCountry,
  };
}

function cellText(value: CellValue): string {
  if (value == null) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value !== "object") return String(value).trim();
  if ("richText" in value) return value.richText.map((part) => part.text).join("").trim();
  if ("text" in value) return value.text.trim();
  if ("result" in value) {
    const result = value.result;
    if (result == null || (typeof result === "object" && !(result instanceof Date))) return "";
    return cellText(result);
  }
  return "";
}

export async function parseContactSpreadsheet(
  buffer: Buffer,
  format: "xlsx" | "csv",
) {
  const workbook = new ExcelJS.Workbook();
  if (format === "xlsx") {
    await workbook.xlsx.read(Readable.from([buffer]));
  } else {
    await workbook.csv.read(Readable.from([buffer]));
  }

  const worksheet = workbook.worksheets[0];
  if (!worksheet) {
    throw new ContactImportInputError("The spreadsheet does not contain a worksheet.");
  }

  const headerRow = worksheet.getRow(1);
  const columns = new Map<ContactField, number>();
  for (let column = 1; column <= headerRow.cellCount; column += 1) {
    const header = normalizeHeader(cellText(headerRow.getCell(column).value));
    const field = CONTACT_FIELDS.find((key) =>
      HEADER_ALIASES[key].includes(header),
    );
    if (field && !columns.has(field)) columns.set(field, column);
  }

  const requiredHeaders: ContactField[] = ["name", "addressLine1"];
  const missingHeaders = requiredHeaders.filter((field) => !columns.has(field));
  if (missingHeaders.length > 0) {
    throw new ContactImportInputError(
      `Missing required columns: ${missingHeaders.join(", ")}.`,
    );
  }
  const rows: SpreadsheetContactRow[] = [];
  let rowLimitSkipped = 0;
  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;

    const readCell = (field: ContactField) => {
      const column = columns.get(field);
      return column === undefined ? "" : cellText(row.getCell(column).value);
    };
    const fields = {
      name: readCell("name"),
      email: readCell("email"),
      phone: readCell("phone"),
      birthday: readCell("birthday"),
      familyMembers: readCell("familyMembers"),
      addressLine1: readCell("addressLine1"),
      addressLine2: readCell("addressLine2"),
      addressCity: readCell("addressCity"),
      addressRegion: readCell("addressRegion"),
      addressPostalCode: readCell("addressPostalCode"),
      addressCountry: readCell("addressCountry"),
      company: readCell("company"),
      notes: readCell("notes"),
    };

    if (Object.values(fields).every((value) => !value)) return;
    if (rows.length >= MAX_CONTACT_IMPORT_ROWS) {
      rowLimitSkipped += 1;
      return;
    }

    const address = splitEmbeddedAddress(fields);
    rows.push({ rowNumber, ...fields, ...address });
  });

  return { rows, rowLimitSkipped };
}

function googleSheetsExportUrl(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ContactImportInputError("Enter a valid Google Sheets link.");
  }

  if (
    url.protocol !== "https:" ||
    url.hostname !== "docs.google.com" ||
    url.port ||
    url.username ||
    url.password
  ) {
    throw new ContactImportInputError("Use a Google Sheets link from docs.google.com.");
  }

  const publishedMatch = url.pathname.match(
    /^\/spreadsheets\/d\/e\/([A-Za-z0-9_-]+)\/pubhtml\/?$/,
  );
  const sheetMatch = url.pathname.match(
    /^\/spreadsheets\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]+)(?:\/|$)/,
  );
  const sheetId = publishedMatch?.[1] ?? sheetMatch?.[1];
  if (!sheetId) {
    throw new ContactImportInputError("Use a Google Sheets spreadsheet link.");
  }

  const gid = url.searchParams.get("gid") ?? new URLSearchParams(url.hash.slice(1)).get("gid");
  if (gid && !/^\d+$/.test(gid)) {
    throw new ContactImportInputError("The Google Sheets tab link is invalid.");
  }

  const exportUrl = publishedMatch
    ? new URL(`https://docs.google.com/spreadsheets/d/e/${sheetId}/pub`)
    : new URL(`https://docs.google.com/spreadsheets/d/${sheetId}/export`);
  exportUrl.searchParams.set(publishedMatch ? "output" : "format", "csv");
  if (gid) exportUrl.searchParams.set("gid", gid);
  return exportUrl;
}

async function readLimitedResponse(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw new ContactImportInputError("Google Sheets returned an empty response.");

  const chunks: Buffer[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_CONTACT_IMPORT_BYTES) {
        await reader.cancel();
        throw new ContactImportInputError("The spreadsheet must be no larger than 4 MB.");
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks);
}

export async function fetchGoogleSheetCsv(value: string) {
  const exportUrl = googleSheetsExportUrl(value);
  const response = await fetch(exportUrl, {
    cache: "no-store",
    headers: { Accept: "text/csv" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new ContactImportInputError(
      "Could not access that sheet. Make sure it is public or published, then try again.",
    );
  }

  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (contentType.includes("text/html")) {
    throw new ContactImportInputError(
      "That sheet is private. Share it publicly or publish it before importing.",
    );
  }

  const contentLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_CONTACT_IMPORT_BYTES) {
    throw new ContactImportInputError("The spreadsheet must be no larger than 4 MB.");
  }

  return readLimitedResponse(response);
}
