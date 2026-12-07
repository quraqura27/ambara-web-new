import { notFound } from "next/navigation";

import { ConsignmentNotePrintDocument } from "@/components/consignment-notes/consignment-note-print";
import { requireBookingClient } from "@/lib/bookings/auth";
import type { BookingLanguage } from "@/lib/bookings/core";
import { findClientBooking, getBookingPrintLabels } from "@/lib/bookings/data";

export default async function ClientBookingPrint({ params }: { params: Promise<{ language: BookingLanguage; number: string }> }) {
  const { number, language } = await params;
  const client = await requireBookingClient(language);
  const booking = await findClientBooking(number, client.id);
  if (!booking) notFound();
  const labels = await getBookingPrintLabels(booking);
  if (!labels) notFound();
  return (
    <ConsignmentNotePrintDocument
      labels={labels}
      title={`Consignment Note ${booking.trackingNumber}`}
      pendingReview={booking.status !== "confirmed"}
      labelVersion={booking.labelVersion}
    />
  );
}
