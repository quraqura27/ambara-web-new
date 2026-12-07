import Link from "next/link";

import { BookingBadge, BookingPagination } from "@/components/bookings/booking-ui";
import { bookingButtonClass, bookingPanelClass } from "@/components/bookings/styles";
import { clientPortalPaths, requireBookingClient } from "@/lib/bookings/auth";
import { bookingCountryName, type BookingLanguage } from "@/lib/bookings/core";
import { listClientBookings } from "@/lib/bookings/data";

export default async function ClientBookings({ params, searchParams }: {
  params: Promise<{ language: BookingLanguage }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { language } = await params;
  const id = language === "id";
  const client = await requireBookingClient(language);
  const page = Math.min(10000, Math.max(1, Number.parseInt((await searchParams).page ?? "", 10) || 1));
  const rows = await listClientBookings(client.id, page);
  const base = `/client-bookings/${language}`;
  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:py-12">
      <Link className="text-sm text-blue-300 hover:underline" href={clientPortalPaths[language]}>← Client Portal</Link>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold">{id ? "Booking pengiriman" : "Shipment bookings"}</h1>
        <Link className={bookingButtonClass} href={`${base}/new`}>{id ? "Buat booking" : "New booking"}</Link>
      </div>
      {rows.length ? (
        <ul className="space-y-3">
          {rows.slice(0, 25).map((booking) => (
            <li key={booking.trackingNumber}>
              <Link className={`${bookingPanelClass} flex flex-wrap items-center justify-between gap-3 hover:border-blue-500/50`} href={`${base}/${booking.trackingNumber}`}>
                <div className="min-w-0 break-words">
                  <p className="font-semibold text-blue-200">{booking.trackingNumber}</p>
                  <p className="mt-1 text-sm text-slate-300">{booking.pickup.city}, {bookingCountryName(booking.pickup.countryCode, language)} → {booking.delivery.city}, {bookingCountryName(booking.delivery.countryCode, language)}</p>
                  <p className="mt-1 text-xs text-slate-400">{new Intl.DateTimeFormat(language, { dateStyle: "medium", timeZone: "Asia/Jakarta" }).format(booking.createdAt)}</p>
                </div>
                <BookingBadge status={booking.status} language={language} />
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className={bookingPanelClass}>{id ? "Belum ada booking di halaman ini." : "No bookings on this page."}</p>}
      <BookingPagination href={(next) => `${base}?page=${next}`} page={page} hasNext={rows.length > 25} language={language} />
    </main>
  );
}
