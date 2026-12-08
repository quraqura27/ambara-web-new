import type { BookingAddress } from "./core";

export type DirectoryOption = [id: string, name: string];
export type DirectoryCity = [id: string, provinceId: string, name: string];

export type AddressDirectory = {
  provinces: DirectoryOption[];
  cities: DirectoryCity[];
  districts: Record<string, DirectoryOption[]>;
  postalCodes: Record<string, string[]>;
  districtPostalDefaults?: Record<string, string>;
};

export function searchAddressText(value: string) {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(/\s+/g, " ");
}

export function directoryProvinceAliases(countryCode: string, provinceId: string): string[] {
  return countryCode === "ID" && provinceId === "31" ? ["DKI Jakarta", "DKI"] : [];
}

export function directoryCities(directory: AddressDirectory | null, provinceId: string, province: string) {
  if (!directory) return [];
  if (provinceId) {
    return directory.cities.filter((city) => city[1] === provinceId);
  }
  if (!province) return directory.cities;
  const matched = directory.provinces.find(([, name]) => searchAddressText(name) === searchAddressText(province));
  return matched ? directory.cities.filter((city) => city[1] === matched[0]) : [];
}

export function directoryPostalCodes(directory: AddressDirectory | null, cityId: string, districtId: string) {
  if (!directory || !cityId) return [];
  if (districtId && directory.districts[cityId]?.some(([id]) => id === districtId) && directory.postalCodes[districtId]) {
    return directory.postalCodes[districtId];
  }
  return directory.postalCodes[cityId] ?? [];
}

export function normalizeDirectoryAddress(address: BookingAddress, directory: AddressDirectory): BookingAddress | null {
  const province = address.provinceId ? directory.provinces.find(([id]) => id === address.provinceId) : undefined;
  const city = address.cityId ? directory.cities.find(([id]) => id === address.cityId) : undefined;
  const cityProvince = city?.[1] ? directory.provinces.find(([id]) => id === city[1]) : undefined;
  const district = address.districtId ? directory.districts[address.cityId ?? ""]?.find(([id]) => id === address.districtId) : undefined;

  if ((address.provinceId && !province) || (address.cityId && !city) || (address.districtId && !district)) return null;
  if (province && city && city[1] !== province[0]) return null;
  if (!province && cityProvince && address.province && searchAddressText(cityProvince[1]) !== searchAddressText(address.province)) return null;

  return {
    ...address,
    province: province?.[1] ?? cityProvince?.[1] ?? address.province,
    provinceId: province?.[0] ?? cityProvince?.[0] ?? address.provinceId,
    city: city?.[2] ?? address.city,
    district: district?.[1] ?? address.district,
  };
}
