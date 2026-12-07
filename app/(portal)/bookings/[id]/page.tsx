import Link from "next/link";
import { notFound } from "next/navigation";

import { BookingBadge, BookingFacts, BookingFiles } from "@/components/bookings/booking-ui";
import { BookingReviewForm } from "@/components/bookings/staff-booking-forms";
import { bookingButtonClass, bookingLinkClass, bookingPanelClass } from "@/components/bookings/styles";
import { requireBookingStaff } from "@/lib/bookings/auth";
import { findStaffBooking, getBookingAttachments } from "@/lib/bookings/data";

export default async function StaffBookingDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireBookingStaff();
  const booking = await findStaffBooking((await params).id);
  if (!booking) notFound();
  const files = await getBookingAttachments(booking.id);
  const editable = booking.status === "submitted" || booking.status === "in_review";
  const canConvert = booking.status === "in_review" && booking.originIata && booking.destinationIata;
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <Link className="text-sm text-blue-300 hover:underline" href="/bookings">← Client bookings</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="mb-2 text-3xl font-bold">{booking.trackingNumber}</h1>
          <BookingBadge status={booking.status} />
        </div>
        <div className="flex flex-wrap gap-2">
          {canConvert && <Link className={bookingButtonClass} href={`/shipments/new?booking=${booking.id}`}>Create shipment</Link>}
          {booking.status === "confirmed" && <Link className={bookingButtonClass} href={`/shipments/${booking.trackingNumber}`}>Open shipment</Link>}
          {booking.status !== "rejected" && <Link className={bookingLinkClass} href={`/bookings/${booking.id}/print`}>Print CN</Link>}
        </div>
      </div>
      <BookingFacts booking={booking} />
      <BookingFiles files={files} staff />
      {editable && (
        <>
          {!canConvert && <p className="text-sm text-slate-400">Save the review with both airport codes to open the shipment form.</p>}
          <BookingReviewForm booking={{
            id: booking.id, revision: booking.revision, originIata: booking.originIata,
            destinationIata: booking.destinationIata, pieces: booking.pieces, internalNote: booking.internalNote,
          }} />
        </>
      )}
      {!editable && (booking.internalNote || booking.rejectionReason) && (
        <section className={`${bookingPanelClass} space-y-2 text-sm`}>
          {booking.rejectionReason && <p><strong>Client-facing reason:</strong> {booking.rejectionReason}</p>}
          {booking.internalNote && <p><strong>Internal note:</strong> {booking.internalNote}</p>}
        </section>
      )}
    </div>
  );
}
