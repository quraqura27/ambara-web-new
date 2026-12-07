import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { normalizeDirectoryAddress, type AddressDirectory } from "./address-directory";
import { isBookingCountry, type BookingAddress } from "./core";

export async function validateBookingDirectoryAddresses(pickup: BookingAddress, delivery: BookingAddress) {
  const pending = new Map<string, Promise<AddressDirectory>>();

  async function normalize(address: BookingAddress) {
    if (!address.provinceId && !address.cityId && !address.districtId) return address;
    if (!isBookingCountry(address.countryCode)) return null;
    let lookup = pending.get(address.countryCode);
    if (!lookup) {
      lookup = readFile(join(process.cwd(), "public", "booking-directory", `${address.countryCode}.json`), "utf8")
        .then((data) => JSON.parse(data) as AddressDirectory);
      pending.set(address.countryCode, lookup);
    }
    return normalizeDirectoryAddress(address, await lookup);
  }

  return Promise.all([normalize(pickup), normalize(delivery)]);
}
