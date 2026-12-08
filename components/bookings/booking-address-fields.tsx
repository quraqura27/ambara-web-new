"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

import {
  directoryCities,
  directoryPostalCodes,
  directoryProvinceAliases,
  searchAddressText,
  type AddressDirectory,
  type DirectoryOption,
} from "@/lib/bookings/address-directory";
import type { BookingLanguage } from "@/lib/bookings/core";

import { bookingInputClass } from "./styles";

const addressCopy = {
  en: {
    country: "Country", province: "State / Province (if applicable)", city: "City / Municipality",
    district: "District / County (if applicable)", address: "Street name and number", postal: "Postal code (if applicable)",
    manual: "Use typed value", loading: "Loading region suggestions…",
  },
  id: {
    country: "Negara", province: "Provinsi / Negara Bagian (jika ada)", city: "Kota / Kabupaten",
    district: "Kecamatan / Distrik (jika ada)", address: "Nama jalan dan nomor", postal: "Kode pos (jika ada)",
    manual: "Gunakan isian manual", loading: "Memuat saran wilayah…",
  },
};

const countryDirectories = new Map<string, Promise<AddressDirectory>>();

function fetchDirectory(country: string) {
  let pending = countryDirectories.get(country);
  if (!pending) {
    pending = fetch(`/booking-directory/${country}.json`).then(async (response) => {
      if (!response.ok) throw new Error("Address directory is unavailable");
      return await response.json() as AddressDirectory;
    }).catch((error) => {
      countryDirectories.delete(country);
      throw error;
    });
    countryDirectories.set(country, pending);
  }
  return pending;
}

type AddressPart = { id: string; name: string };
type Suggestion = AddressPart & { detail?: string; aliases?: string[] };
const emptyPart: AddressPart = { id: "", name: "" };

function AddressSuggestion({
  name, label, value, options, onChange, manual, invalid, required = false, maxLength = 100,
}: {
  name: string;
  label: string;
  value: AddressPart;
  options: Suggestion[];
  onChange: (value: AddressPart) => void;
  manual: string;
  invalid?: boolean;
  required?: boolean;
  maxLength?: number;
}) {
  const inputId = useId();
  const listId = `${inputId}-suggestions`;
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const allowExactMatch = useRef(true);
  const matches = useMemo(() => {
    if (!open) return [];
    const query = searchAddressText(value.name);
    const first: Suggestion[] = [];
    const other: Suggestion[] = [];
    for (const option of options) {
      const names = [option.name, ...(option.aliases ?? [])].map(searchAddressText);
      if (names.some((name) => name.startsWith(query))) {
        first.push(option);
        if (first.length === 8) break;
      } else if (other.length < 8 && names.some((name) => name.includes(query))) {
        other.push(option);
      }
    }
    return [...first, ...other].slice(0, 8);
  }, [open, options, value.name]);
  const manualOption = Boolean(value.name.trim() && !value.id && options.length);
  const count = matches.length + Number(manualOption);
  const expanded = open && count > 0;

  function choose(index: number) {
    const picked = matches[index];
    if (picked) onChange({ id: picked.id, name: picked.name });
    else allowExactMatch.current = false;
    setOpen(false);
    setActiveIndex(-1);
  }

  return (
    <div className="relative grid gap-1.5" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) {
        if (!value.id && value.name.trim() && allowExactMatch.current) {
          const query = searchAddressText(value.name);
          const exact = options.filter((option) =>
            [option.name, ...(option.aliases ?? [])].some((name) => searchAddressText(name) === query),
          );
          if (exact.length === 1) onChange({ id: exact[0].id, name: exact[0].name });
        }
        setOpen(false);
        setActiveIndex(-1);
      }
    }}>
      <label className="text-sm text-slate-200" htmlFor={inputId}>{label}</label>
      <input
        aria-activedescendant={expanded && activeIndex >= 0 && activeIndex < count ? `${listId}-${activeIndex}` : undefined}
        aria-autocomplete="list"
        aria-controls={expanded ? listId : undefined}
        aria-expanded={expanded}
        aria-invalid={invalid || undefined}
        autoComplete="off"
        className={`${bookingInputClass}${invalid ? " border-rose-500" : ""}`}
        id={inputId}
        maxLength={maxLength}
        name={name}
        onChange={(event) => {
          allowExactMatch.current = true;
          onChange({ id: "", name: event.currentTarget.value });
          setOpen(true);
          setActiveIndex(-1);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setOpen(false);
            setActiveIndex(-1);
          } else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && options.length) {
            event.preventDefault();
            setOpen(true);
            if (count) {
              setActiveIndex((index) => event.key === "ArrowDown" ? (index + 1) % count : (index <= 0 ? count - 1 : index - 1));
            }
          } else if (event.key === "Enter" && expanded && activeIndex >= 0 && activeIndex < count) {
            event.preventDefault();
            choose(activeIndex);
          }
        }}
        required={required}
        role="combobox"
        value={value.name}
      />
      {expanded && (
        <ul className="absolute inset-x-0 top-full z-10 mt-1 max-h-48 overflow-y-auto rounded-md border border-slate-700 bg-slate-950 p-1 shadow-xl" id={listId} role="listbox">
          {[...matches.map((option) => ({ ...option, label: option.name })), ...(manualOption ? [{ id: "", label: manual, detail: value.name }] : [])].map((option, index) => (
            <li key={option.id} role="presentation">
              <button
                aria-selected={index === activeIndex}
                className={`block w-full rounded p-2 text-left text-sm text-slate-100 hover:bg-slate-800 ${index === activeIndex ? "bg-slate-800" : ""}`}
                id={`${listId}-${index}`}
                onClick={() => choose(index)}
                onMouseDown={(event) => event.preventDefault()}
                role="option"
                tabIndex={-1}
                type="button"
              >
                <span className="block">{option.label}</span>
                {option.detail && <span className="block text-xs text-slate-400">{option.detail}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function suggestions(options: DirectoryOption[]): Suggestion[] {
  return options.map(([id, name]) => ({ id, name }));
}

export function BookingAddressFields({ part, language, countries, errors }: {
  part: "pickup" | "delivery";
  language: BookingLanguage;
  countries: { code: string; name: string }[];
  errors?: Record<string, string>;
}) {
  const t = addressCopy[language];
  const [country, setCountry] = useState("ID");
  const [province, setProvince] = useState(emptyPart);
  const [city, setCity] = useState(emptyPart);
  const [district, setDistrict] = useState(emptyPart);
  const [address, setAddress] = useState("");
  const [postal, setPostal] = useState(emptyPart);
  const [loaded, setLoaded] = useState<{ country: string; directory: AddressDirectory | null } | null>(null);

  useEffect(() => {
    let current = true;
    void fetchDirectory(country).then(
      (directory) => { if (current) setLoaded({ country, directory }); },
      () => { if (current) setLoaded({ country, directory: null }); },
    );
    return () => { current = false; };
  }, [country]);

  const directory = loaded?.country === country ? loaded.directory : null;
  const provinceOptions = useMemo(() => (directory?.provinces ?? []).map(([id, name]) => ({
    id, name, aliases: directoryProvinceAliases(country, id),
  })), [country, directory]);
  const cityOptions = useMemo(() => {
    const provinceNames = new Map(provinceOptions.map(({ id, name }) => [id, name]));
    return directoryCities(directory, province.id, province.name).map(([id, provinceId, name]) => ({
      id,
      name,
      detail: (country !== "ID" ? directory?.districts[id]?.[0]?.[1] : undefined) ?? provinceNames.get(provinceId),
    }));
  }, [country, directory, province.id, province.name, provinceOptions]);
  const districtOptions = useMemo(() => suggestions(directory?.districts[city.id] ?? []), [directory, city.id]);
  const postalOptions = useMemo(() => directoryPostalCodes(directory, city.id, district.id).map((code) => ({ id: code, name: code })), [directory, city.id, district.id]);
  const invalid = (field: string) => Boolean(errors?.[`${part}${field}`]);

  return (
    <>
      <label className="grid gap-1.5 text-sm text-slate-200">
        <span>{t.country}</span>
        <select
          aria-invalid={invalid("Country") || undefined}
          className={bookingInputClass}
          name={`${part}Country`}
          onChange={(event) => {
            setCountry(event.currentTarget.value);
            setProvince(emptyPart);
            setCity(emptyPart);
            setDistrict(emptyPart);
            setAddress("");
            setPostal(emptyPart);
          }}
          required
          value={country}
        >
          {countries.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
        </select>
      </label>
      <AddressSuggestion name={`${part}Province`} label={t.province} value={province} options={provinceOptions} manual={t.manual}
        invalid={invalid("Province")} onChange={(value) => {
          setProvince(value);
          setCity(emptyPart);
          setDistrict(emptyPart);
          setPostal(emptyPart);
        }} />
      <input name={`${part}ProvinceId`} type="hidden" value={province.id} />
      <AddressSuggestion name={`${part}City`} label={t.city} value={city} options={cityOptions} manual={t.manual}
        invalid={invalid("City")} required onChange={(value) => {
          setCity(value);
          setDistrict(emptyPart);
          setPostal(emptyPart);
          if (value.id && !province.id) {
            const parent = directory?.cities.find(([id]) => id === value.id)?.[1];
            const choice = provinceOptions.find(({ id }) => id === parent);
            if (choice) setProvince(choice);
          }
        }} />
      <input name={`${part}CityId`} type="hidden" value={city.id} />
      <AddressSuggestion name={`${part}District`} label={t.district} value={district} options={districtOptions} manual={t.manual}
        invalid={invalid("District")} onChange={(value) => {
          setDistrict(value);
          const suggested = value.id ? directory?.districtPostalDefaults?.[value.id] : undefined;
          setPostal(suggested ? { id: suggested, name: suggested } : emptyPart);
        }} />
      <input name={`${part}DistrictId`} type="hidden" value={district.id} />
      <label className="grid gap-1.5 text-sm text-slate-200">
        <span>{t.address}</span>
        <input aria-invalid={invalid("Address") || undefined} className={bookingInputClass} maxLength={500} name={`${part}Address`}
          onChange={(event) => setAddress(event.currentTarget.value)} required value={address} />
      </label>
      <AddressSuggestion name={`${part}PostalCode`} label={t.postal} value={postal} options={postalOptions} manual={t.manual}
        invalid={invalid("PostalCode")} maxLength={16} onChange={setPostal} />
      {loaded?.country !== country && <p className="text-xs text-slate-400 sm:col-span-2" role="status">{t.loading}</p>}
    </>
  );
}
