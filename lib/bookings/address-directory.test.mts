import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { directoryCities, directoryPostalCodes, directoryProvinceAliases, normalizeDirectoryAddress, searchAddressText, type AddressDirectory } from "./address-directory.ts";
import { bookingAddressText, bookingAirportCityKeys, bookingCountryOptions, type BookingAddress } from "./core.ts";

function directory(country: string) {
  return JSON.parse(readFileSync(new URL(`../../public/booking-directory/${country}.json`, import.meta.url), "utf8")) as AddressDirectory;
}

const address: BookingAddress = {
  name: "Client", phone: "+6281234567880", address: "Jalan Demo 10", city: "Jakarta",
  countryCode: "ID", postalCode: "10110",
};

test("the snapshot covers every supported country code", () => {
  const countries = bookingCountryOptions("en");
  assert.equal(countries.length, 249);
  for (const { code } of countries) assert.ok(Array.isArray(directory(code).cities), code);
  assert.ok(directory("MY").cities.some(([, , name]) => name === "Kuala Lumpur"));
  assert.ok(directory("GB").cities.some(([, , name]) => name === "London"));
  assert.equal(searchAddressText("  São  Paulo  "), "sao paulo");
  assert.deepEqual(directoryProvinceAliases("ID", "31"), ["DKI Jakarta", "DKI"]);
  assert.deepEqual(directoryProvinceAliases("MY", "31"), []);
});

test("Indonesian addresses have filtered cities, districts and postal data", () => {
  const id = directory("ID");
  const jakarta = directoryCities(id, "31", "");
  assert(jakarta.some(([code]) => code === "31.71"));
  assert(!jakarta.some(([code]) => code === "36.03"));
  assert(id.districts["31.71"].some(([, name]) => name === "Gambir"));
  const districtWithPostcode = Object.entries(id.districts)
    .flatMap(([city, districts]) => districts.map(([district]) => [city, district]))
    .find(([city, district]) => directoryPostalCodes(id, city, district).length > 0);
  assert(districtWithPostcode);
  assert(directoryPostalCodes(id, ...districtWithPostcode as [string, string]).every((code) => /^\d{5}$/.test(code)));
});

test("the server canonicalizes selected areas and rejects cross-region selections", () => {
  const id = directory("ID");
  const selected = normalizeDirectoryAddress({
    ...address, provinceId: "31", cityId: "31.71", districtId: "31.71.01", city: "Other",
  }, id);
  assert.equal(selected?.city, "Kota Administrasi Jakarta Pusat");
  assert.ok(selected?.district);
  assert(bookingAddressText(selected!).includes("Daerah Khusus Ibukota Jakarta"));
  assert.deepEqual(bookingAirportCityKeys(selected!), ["kota administrasi jakarta pusat", "jakarta pusat", "jakarta"]);
  assert.equal(normalizeDirectoryAddress({ ...address, provinceId: "36", cityId: "31.71" }, id), null);
  assert.equal(normalizeDirectoryAddress({ ...address, cityId: "31.71", districtId: "36.03.01" }, id), null);
});

test("manual and previously stored addresses remain readable", () => {
  assert.equal(normalizeDirectoryAddress(address, directory("ID"))?.city, address.city);
  assert.equal(bookingAddressText(address), "Jalan Demo 10, Jakarta, 10110, Indonesia");
});
