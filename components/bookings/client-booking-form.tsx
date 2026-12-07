"use client";

import { useActionState, useState, type ChangeEvent } from "react";

import { submitAirBooking } from "@/actions/bookings";
import { bookingCargoLabels, maxBookingPieces, type BookingLanguage } from "@/lib/bookings/core";
import { bookingButtonClass, bookingInputClass, bookingPanelClass } from "./styles";

const copy = {
  en: {
    pickup: "Pickup address", delivery: "Delivery address", name: "Contact name", phone: "Phone number", address: "Street address",
    city: "City", country: "Country", postal: "Postal code (if applicable)", cargo: "Cargo details", ready: "Cargo ready date",
    commodity: "Commodity", kind: "Cargo type", pieces: "Total pieces", weight: "Total gross weight (kg)", dimensions: "Dimensions per piece (cm)",
    length: "Length", width: "Width", height: "Height", instructions: "Handling instructions (optional)",
    files: "Attachments (optional)", fileHint: "PDF, JPEG or PNG. Up to 3 files, 4 MB combined.",
    submit: "Submit booking", submitting: "Submitting…", invalid: "Check the highlighted fields.",
    badFiles: "Check the file types, file count, and total size.", failed: "Booking could not be saved. Try again.",
  },
  id: {
    pickup: "Alamat pickup", delivery: "Alamat tujuan", name: "Nama kontak", phone: "Nomor telepon", address: "Alamat lengkap",
    city: "Kota", country: "Negara", postal: "Kode pos (jika ada)", cargo: "Detail kargo", ready: "Tanggal kargo siap",
    commodity: "Komoditas", kind: "Jenis kargo", pieces: "Total koli", weight: "Total berat kotor (kg)", dimensions: "Dimensi per koli (cm)",
    length: "Panjang", width: "Lebar", height: "Tinggi", instructions: "Instruksi penanganan (opsional)",
    files: "Lampiran (opsional)", fileHint: "PDF, JPEG atau PNG. Maksimal 3 file dengan total 4 MB.",
    submit: "Kirim booking", submitting: "Mengirim…", invalid: "Periksa kolom yang ditandai.",
    badFiles: "Periksa jenis, jumlah, dan total ukuran file.", failed: "Booking belum berhasil disimpan. Coba lagi.",
  },
};

export function ClientBookingForm({ language, submissionKey, countries }: {
  language: BookingLanguage;
  submissionKey: string;
  countries: { code: string; name: string }[];
}) {
  const t = copy[language];
  const [state, action, pending] = useActionState(submitAirBooking.bind(null, language), {});
  const [values, setValues] = useState<Record<string, string>>({ pickupCountry: "ID", deliveryCountry: "ID", cargoType: "general" });

  function inputProps(name: string) {
    const invalid = Boolean(state.fields?.[name]);
    return {
      name,
      value: values[name] ?? "",
      className: `${bookingInputClass}${invalid ? " border-rose-500" : ""}`,
      "aria-invalid": invalid || undefined,
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const value = event.currentTarget.value;
        setValues((old) => ({ ...old, [name]: value }));
      },
    };
  }

  function field(name: string, label: string, options: React.ComponentProps<"input"> = {}) {
    return (
      <label className="grid gap-1.5 text-sm text-slate-200">
        <span>{label}</span>
        <input {...inputProps(name)} required {...options} />
      </label>
    );
  }

  return (
    <form action={action} className="space-y-5">
      <input name="submissionKey" type="hidden" value={submissionKey} />
      <div className="grid gap-4 lg:grid-cols-2">
        {(["pickup", "delivery"] as const).map((part) => (
          <fieldset className={`${bookingPanelClass} grid gap-3 sm:grid-cols-2`} key={part}>
            <legend className="px-2 font-semibold">{t[part]}</legend>
            {field(`${part}Name`, t.name, { maxLength: 120 })}
            {field(`${part}Phone`, t.phone, { maxLength: 35, type: "tel" })}
            <label className="grid gap-1.5 text-sm text-slate-200 sm:col-span-2">
              <span>{t.address}</span><textarea {...inputProps(`${part}Address`)} rows={2} maxLength={500} required />
            </label>
            {field(`${part}City`, t.city, { maxLength: 100 })}
            <label className="grid gap-1.5 text-sm text-slate-200">
              <span>{t.country}</span><select {...inputProps(`${part}Country`)} required>{countries.map((country) => <option key={country.code} value={country.code}>{country.name}</option>)}</select>
            </label>
            {field(`${part}PostalCode`, t.postal, { maxLength: 16, required: false })}
          </fieldset>
        ))}
      </div>
      <fieldset className={`${bookingPanelClass} grid gap-4 sm:grid-cols-2 lg:grid-cols-3`}>
        <legend className="px-2 font-semibold">{t.cargo}</legend>
        {field("readyDate", t.ready, { type: "date" })}
        {field("commodity", t.commodity, { maxLength: 160 })}
        <label className="grid gap-1.5 text-sm text-slate-200">
          <span>{t.kind}</span><select {...inputProps("cargoType")} required>{Object.entries(bookingCargoLabels[language]).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
        </label>
        {field("pieces", t.pieces, { type: "number", min: 1, max: maxBookingPieces, step: 1 })}
        {field("weightKg", t.weight, { type: "number", min: "0.01", max: 999999, step: "0.01" })}
        <div className="sm:col-span-2 lg:col-span-3">
          <p className="mb-2 text-sm font-semibold">{t.dimensions}</p>
          <div className="grid grid-cols-3 gap-3">
            {field("lengthCm", t.length, { type: "number", min: "0.01", max: 10000, step: "0.01" })}
            {field("widthCm", t.width, { type: "number", min: "0.01", max: 10000, step: "0.01" })}
            {field("heightCm", t.height, { type: "number", min: "0.01", max: 10000, step: "0.01" })}
          </div>
        </div>
        <label className="grid gap-1.5 text-sm text-slate-200 sm:col-span-2 lg:col-span-3">
          <span>{t.instructions}</span><textarea {...inputProps("handlingInstructions")} rows={2} maxLength={1200} />
        </label>
      </fieldset>
      <label className={`${bookingPanelClass} grid gap-2 text-sm`}>
        <span className="font-semibold">{t.files}</span>
        <input accept="application/pdf,image/jpeg,image/png" className={bookingInputClass} multiple name="attachments" type="file" />
        <span className="text-slate-400">{t.fileHint}</span>
      </label>
      {state.error && <p role="alert" className="text-sm text-rose-300">{state.error === "fields" ? t.invalid : state.error === "files" ? t.badFiles : t.failed}</p>}
      <button className={bookingButtonClass} disabled={pending} type="submit">{pending ? t.submitting : t.submit}</button>
    </form>
  );
}
