import Link from "next/link";

import {
  bookingAddressText,
  bookingCargoLabels,
  bookingStatusLabels,
  isDomesticBooking,
  type BookingLanguage,
} from "@/lib/bookings/core";
import type { AirBooking } from "@/lib/bookings/data";

import { bookingLinkClass, bookingPanelClass } from "./styles";

export function BookingFacts({ booking, language = "en" }: { booking: AirBooking; language?: BookingLanguage }) {
  const id = language === "id";
  const cargo = Object.entries(bookingCargoLabels[language]).find(([value]) => value === booking.cargoType)?.[1] ?? booking.cargoType;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {([["pickup", "Pickup"], ["delivery", id ? "Penerima" : "Delivery"]] as const).map(([key, title]) => (
        <section className={bookingPanelClass} key={key}>
          <h2 className="font-semibold">{title}</h2>
          <p className="mt-2 break-words text-sm text-slate-300">{booking[key].name} · {booking[key].phone}</p>
          <p className="mt-1 break-words text-sm text-slate-300">{bookingAddressText(booking[key], language)}</p>
          <p className="mt-2 text-sm text-slate-300">
            {id ? "Bandara" : "Airport"}: {(key === "pickup" ? booking.originIata : booking.destinationIata) ?? (id ? "Akan ditentukan tim" : "Pending staff review")}
          </p>
        </section>
      ))}
      <section className={`${bookingPanelClass} md:col-span-2`}>
        <h2 className="font-semibold">{id ? "Kargo" : "Cargo"}</h2>
        <dl className="mt-3 grid gap-3 break-words text-sm sm:grid-cols-2 lg:grid-cols-3">
          <Fact label={id ? "Layanan" : "Service"}>{isDomesticBooking(booking.pickup, booking.delivery) ? (id ? "Domestik" : "Domestic") : (id ? "Internasional" : "International")} · Air freight door-to-door</Fact>
          <Fact label={id ? "Tanggal kargo siap" : "Cargo ready date"}>{booking.readyDate}</Fact>
          <Fact label={id ? "Komoditas" : "Commodity"}>{booking.commodity}</Fact>
          <Fact label={id ? "Jenis kargo" : "Cargo type"}>{cargo}</Fact>
          <Fact label={id ? "Jumlah koli dan berat" : "Pieces and gross weight"}>{booking.pieces} {id ? "koli" : "pcs"} · {booking.weightKg} kg</Fact>
          <Fact label={id ? "Dimensi per koli" : "Dimensions per piece"}>{booking.dimensionsCm.length} × {booking.dimensionsCm.width} × {booking.dimensionsCm.height} cm</Fact>
          {booking.handlingInstructions && <Fact label={id ? "Instruksi penanganan" : "Handling instructions"}>{booking.handlingInstructions}</Fact>}
        </dl>
      </section>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><dt className="text-slate-400">{label}</dt><dd className="mt-1 text-slate-100">{children}</dd></div>;
}

export function BookingBadge({ status, language = "en" }: { status: AirBooking["status"]; language?: BookingLanguage }) {
  const colors = status === "confirmed" ? "bg-emerald-500/15 text-emerald-200" : status === "rejected" ? "bg-rose-500/15 text-rose-200" : "bg-amber-500/15 text-amber-200";
  return <span className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${colors}`}>{bookingStatusLabels[language][status]}</span>;
}

export function BookingFiles({ files, language = "en", staff = false }: {
  files: { id: string; fileName: string }[];
  language?: BookingLanguage;
  staff?: boolean;
}) {
  return (
    <section className={bookingPanelClass}>
      <h2 className="font-semibold">{language === "id" ? "Lampiran" : "Attachments"}</h2>
      {files.length ? (
        <ul className="mt-2 space-y-2 text-sm">
          {files.map((file) => (
            <li key={file.id}><a className="break-all text-blue-300 underline" href={`/api/booking-attachments/${file.id}${staff ? "?staff=1" : ""}`}>{file.fileName}</a></li>
          ))}
        </ul>
      ) : <p className="mt-2 text-sm text-slate-400">{language === "id" ? "Belum ada lampiran." : "No attachments."}</p>}
    </section>
  );
}

export function BookingPagination({ href, page, hasNext, language = "en" }: {
  href: (page: number) => string; page: number; hasNext: boolean; language?: BookingLanguage;
}) {
  if (page === 1 && !hasNext) return null;
  return (
    <nav aria-label={language === "id" ? "Halaman booking" : "Booking pages"} className="flex items-center gap-3">
      {page > 1 && <Link className={bookingLinkClass} href={href(page - 1)}>{language === "id" ? "Sebelumnya" : "Previous"}</Link>}
      <span className="text-sm text-slate-400">{page}</span>
      {hasNext && <Link className={bookingLinkClass} href={href(page + 1)}>{language === "id" ? "Berikutnya" : "Next"}</Link>}
    </nav>
  );
}
