import Link from "next/link";
import { notFound } from "next/navigation";

import { BookingBadge, BookingFacts, BookingFiles } from "@/components/bookings/booking-ui";
import { bookingButtonClass, bookingLinkClass } from "@/components/bookings/styles";
import { clientPortalPaths, requireBookingClient } from "@/lib/bookings/auth";
import type { BookingLanguage } from "@/lib/bookings/core";
import { findClientBooking, findClientBookingShipmentId, getBookingAttachments } from "@/lib/bookings/data";

export default async function ClientBookingDetail({ params }: { params: Promise<{ language: BookingLanguage; number: string }> }) {
  const { language, number } = await params;
  const client = await requireBookingClient(language);
  const booking = await findClientBooking(number, client.id);
  if (!booking) notFound();
  const id = language === "id";
  const [files, shipmentId] = await Promise.all([
    getBookingAttachments(booking.id),
    findClientBookingShipmentId(booking),
  ]);
  const pending = booking.status === "submitted" || booking.status === "in_review";
  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:py-12">
      <Link className="text-sm text-blue-300 hover:underline" href={`/client-bookings/${language}`}>← {id ? "Daftar booking" : "All bookings"}</Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-slate-400">{id ? "Nomor resi Ambara" : "Ambara tracking number"}</p>
          <h1 className="mb-2 mt-1 text-3xl font-bold">{booking.trackingNumber}</h1>
          <BookingBadge status={booking.status} language={language} />
        </div>
        <div className="flex flex-wrap gap-2">
          {shipmentId && (
            <a className={bookingButtonClass} href={`${clientPortalPaths[language]}?shipment=${shipmentId}`}>
              {id ? "Lihat pengiriman" : "View shipment"}
            </a>
          )}
          {booking.status !== "rejected" && (
            <Link className={shipmentId ? bookingLinkClass : bookingButtonClass} href={`/client-bookings/${language}/${booking.trackingNumber}/print`}>
              {id ? "Cetak CN" : "Print CN"}
            </Link>
          )}
          <a className={bookingLinkClass} href={`/${language}?tracking=${encodeURIComponent(booking.trackingNumber)}`}>{id ? "Lacak resi" : "Track shipment"}</a>
        </div>
      </div>
      {pending && (
        <p className="text-sm text-slate-300">
          {id
            ? "CN bisa dicetak sekarang. Booking akan muncul di tab Pengiriman setelah tim Ambara mengonfirmasinya."
            : "You can print the CN now. The booking will appear in Shipments after Ambara confirms it."}
        </p>
      )}
      {booking.status === "rejected" && <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-4 text-rose-200">{booking.rejectionReason}</p>}
      {booking.labelVersion > 1 && booking.status !== "rejected" && (
        <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-amber-200">
          {id ? "Jumlah koli telah diperbarui. Cetak ulang dan ganti semua label lama." : "The piece count changed. Print a new set and replace all previous labels."}
        </p>
      )}
      <BookingFacts booking={booking} language={language} />
      <BookingFiles files={files} language={language} />
    </main>
  );
}
