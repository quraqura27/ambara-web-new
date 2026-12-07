import { notFound } from "next/navigation";

import { ConsignmentNotePrintDocument } from "@/components/consignment-notes/consignment-note-print";
import { requireBookingStaff } from "@/lib/bookings/auth";
import { findStaffBooking, getBookingPrintLabels } from "@/lib/bookings/data";

export default async function StaffBookingPrint({ params }: { params: Promise<{ id: string }> }) {
  await requireBookingStaff();
  const booking = await findStaffBooking((await params).id);
  const labels = booking && await getBookingPrintLabels(booking);
  if (!booking || !labels) notFound();
  return <ConsignmentNotePrintDocument labelVersion={booking.labelVersion} labels={labels}
    pendingReview={booking.status !== "confirmed"} title={`Consignment Note ${booking.trackingNumber}`} />;
}
