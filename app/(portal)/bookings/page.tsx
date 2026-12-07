import Link from "next/link";

import { BookingBadge, BookingPagination } from "@/components/bookings/booking-ui";
import { bookingButtonClass, bookingInputClass, bookingLinkClass, bookingPanelClass } from "@/components/bookings/styles";
import { requireBookingStaff } from "@/lib/bookings/auth";
import { bookingStatusLabels, bookingStatuses } from "@/lib/bookings/core";
import { listStaffBookings } from "@/lib/bookings/data";

export default async function BookingsPage({ searchParams }: {
  searchParams: Promise<{ status?: string; reference?: string; page?: string }>;
}) {
  await requireBookingStaff();
  const params = await searchParams;
  const status = bookingStatuses.find((option) => option === params.status);
  const reference = typeof params.reference === "string" ? params.reference.trim().slice(0, 40) : "";
  const page = Math.min(10000, Math.max(1, Number.parseInt(params.page ?? "", 10) || 1));
  const rows = await listStaffBookings(status, reference, page);
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">Client bookings</h1>
        <Link className={bookingLinkClass} href="/bookings/airports">Airport mappings</Link>
      </div>
      <form action="/bookings" className={`${bookingPanelClass} flex flex-wrap items-end gap-3`}>
        <label className="grid gap-2 text-sm">Tracking number <input className={bookingInputClass} defaultValue={reference} maxLength={40} name="reference" /></label>
        <label className="grid gap-2 text-sm">Status
          <select className={bookingInputClass} defaultValue={status ?? ""} name="status">
            <option value="">All statuses</option>
            {bookingStatuses.map((option) => <option key={option} value={option}>{bookingStatusLabels.en[option]}</option>)}
          </select>
        </label>
        <button className={bookingButtonClass} type="submit">Filter</button>
      </form>
      <div className="space-y-3">
        {rows.slice(0, 25).map((booking) => (
          <Link className={`${bookingPanelClass} flex flex-wrap items-center justify-between gap-3 hover:border-blue-500/50`} href={`/bookings/${booking.id}`} key={booking.id}>
            <div className="min-w-0 break-words">
              <p className="font-semibold text-blue-200">{booking.trackingNumber}</p>
              <p className="mt-1 text-sm text-slate-200">{booking.companyName || booking.customerName} · {booking.pickup.city} → {booking.delivery.city}</p>
              <p className="mt-1 text-xs text-slate-400">Cargo ready {booking.readyDate}</p>
            </div>
            <BookingBadge status={booking.status} />
          </Link>
        ))}
        {!rows.length && <p className={bookingPanelClass}>No bookings match these filters.</p>}
      </div>
      <BookingPagination href={(next) => `/bookings?${new URLSearchParams({ status: status ?? "", reference, page: String(next) })}`} page={page} hasNext={rows.length > 25} />
    </div>
  );
}
