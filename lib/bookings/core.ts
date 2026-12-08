import countryDirectoryCodes from "./country-codes.json" with { type: "json" };

export const bookingStatuses = ["submitted", "in_review", "confirmed", "rejected"] as const;
export type BookingStatus = (typeof bookingStatuses)[number];
export type BookingLanguage = "en" | "id";

export const bookingCargoTypes = ["general", "dangerous_goods", "battery", "fragile", "perishable"] as const;
export const maxBookingPieces = 999;
export const maxBookingFiles = 3;
export const maxBookingFileBytes = 4 * 1024 * 1024;

export type BookingAddress = {
  name: string;
  phone: string;
  address: string;
  city: string;
  province?: string;
  district?: string;
  provinceId?: string;
  cityId?: string;
  districtId?: string;
  countryCode: string;
  postalCode: string;
};

export type BookingDimensions = { length: number; width: number; height: number };

const countryCodes = new Set(countryDirectoryCodes);
const countryNames = {
  en: new Intl.DisplayNames("en", { type: "region" }),
  id: new Intl.DisplayNames("id", { type: "region" }),
};

export function isBookingCountry(code: string) {
  return countryCodes.has(code);
}

export function bookingCountryName(code: string, language: BookingLanguage = "en") {
  return countryNames[language].of(code) ?? code;
}

export function bookingCountryOptions(language: BookingLanguage) {
  return Array.from(countryCodes, (code) => ({ code, name: bookingCountryName(code, language) }))
    .sort((left, right) => left.name.localeCompare(right.name, language));
}

export function bookingAddressText(address: BookingAddress, language: BookingLanguage = "en") {
  return [
    address.address, address.district, address.city, address.province, address.postalCode, bookingCountryName(address.countryCode, language),
  ].filter(Boolean).join(", ");
}

export function normalizeBookingCity(city: string) {
  return city.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}

export function bookingAirportCityKeys(address: BookingAddress) {
  const city = normalizeBookingCity(address.city);
  if (address.countryCode !== "ID") return [city];
  const locality = city.replace(/^(?:kabupaten|kota)(?: administrasi)?\s+/, "");
  return Array.from(new Set([city, locality, ...(address.cityId?.startsWith("31.") ? ["jakarta"] : [])]));
}

export function isBookingUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function isBookingTrackingNumber(value: string) {
  return /^AA\d{2}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(value);
}

export function isDomesticBooking(pickup: BookingAddress, delivery: BookingAddress) {
  return pickup.countryCode === delivery.countryCode;
}

export const bookingStatusLabels = {
  en: { submitted: "Pending Review", in_review: "In Review", confirmed: "Confirmed", rejected: "Rejected" },
  id: { submitted: "Menunggu Review", in_review: "Dalam Review", confirmed: "Terkonfirmasi", rejected: "Ditolak" },
};

export const bookingCargoLabels = {
  en: { general: "General cargo", dangerous_goods: "Dangerous goods", battery: "Battery", fragile: "Fragile", perishable: "Perishable" },
  id: { general: "Kargo umum", dangerous_goods: "Barang berbahaya", battery: "Baterai", fragile: "Mudah pecah", perishable: "Mudah rusak" },
};

export function bookingFormText(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

export function normalizeBookingPhone(value: string, countryCode: string) {
  const compact = value.replace(/[\s().-]/g, "");
  if (compact.startsWith("00")) return `+${compact.slice(2)}`;
  if (countryCode === "ID" && compact.startsWith("0")) return `+62${compact.slice(1)}`;
  if (countryCode === "ID" && compact.startsWith("62")) return `+${compact}`;
  return compact;
}

export function isBookingPostalCode(value: string, countryCode: string) {
  return !value || (countryCode === "ID" ? /^\d{5}$/.test(value) : /^[A-Za-z0-9][A-Za-z0-9 -]{0,15}$/.test(value));
}

export function isBookingPieceCount(pieces: number) {
  return Number.isInteger(pieces) && pieces > 0 && pieces <= maxBookingPieces;
}

export function parseBookingForm(form: FormData) {
  const fields: Record<string, string> = {};
  const field = (name: string, max: number, required = true) => {
    const value = bookingFormText(form, name);
    if ((required && !value) || value.length > max) fields[name] = "invalid";
    return value;
  };
  const address = (prefix: "pickup" | "delivery"): BookingAddress => {
    const countryCode = field(`${prefix}Country`, 2).toUpperCase();
    const phone = normalizeBookingPhone(field(`${prefix}Phone`, 35), countryCode);
    const postalCode = field(`${prefix}PostalCode`, 16, false);
    if (!isBookingCountry(countryCode)) fields[`${prefix}Country`] = "invalid";
    if (!/^\+?\d{8,15}$/.test(phone)) fields[`${prefix}Phone`] = "invalid";
    if (!isBookingPostalCode(postalCode, countryCode)) fields[`${prefix}PostalCode`] = "invalid";
    return {
      name: field(`${prefix}Name`, 120),
      city: field(`${prefix}City`, 100),
      province: field(`${prefix}Province`, 100, false) || undefined,
      district: field(`${prefix}District`, 100, false) || undefined,
      provinceId: field(`${prefix}ProvinceId`, 32, false) || undefined,
      cityId: field(`${prefix}CityId`, 32, false) || undefined,
      districtId: field(`${prefix}DistrictId`, 32, false) || undefined,
      address: field(`${prefix}Address`, 500),
      countryCode,
      phone,
      postalCode,
    };
  };
  const positiveNumber = (name: string, max: number) => {
    const raw = field(name, 20);
    const number = Number(raw);
    if (!/^\d+(?:\.\d+)?$/.test(raw) || !Number.isFinite(number) || number <= 0 || number > max) fields[name] = "invalid";
    return number;
  };
  const submissionKey = field("submissionKey", 36);
  if (!isBookingUuid(submissionKey)) fields.submissionKey = "invalid";
  const readyDate = field("readyDate", 10);
  const parsedDate = new Date(`${readyDate}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(readyDate) || !Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== readyDate) {
    fields.readyDate = "invalid";
  }
  const cargoType = field("cargoType", 30);
  if (!bookingCargoTypes.some((option) => option === cargoType)) fields.cargoType = "invalid";
  const pieces = positiveNumber("pieces", maxBookingPieces);
  if (!isBookingPieceCount(pieces)) fields.pieces = "invalid";
  const data = {
    pickup: address("pickup"),
    delivery: address("delivery"),
    readyDate,
    commodity: field("commodity", 160),
    cargoType,
    pieces,
    weightKg: String(positiveNumber("weightKg", 999999)),
    dimensionsCm: {
      length: positiveNumber("lengthCm", 10000),
      width: positiveNumber("widthCm", 10000),
      height: positiveNumber("heightCm", 10000),
    },
    handlingInstructions: field("handlingInstructions", 1200, false) || null,
    submissionKey,
  };
  return { data, fields };
}
