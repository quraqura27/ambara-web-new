import { randomUUID } from "crypto";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import {
  getCommonShipmentLocations,
  getCustomersForSelect,
  getShipmentByTracking,
} from "@/actions/shipments";
import {
  GuidedShipmentForm,
  type GuidedShipmentPrefillValues,
} from "@/components/portal/guided-shipment-form";
import { Button } from "@/components/ui/core";
import { requireBookingStaff } from "@/lib/bookings/auth";
import { bookingAddressText } from "@/lib/bookings/core";
import { findStaffBooking } from "@/lib/bookings/data";
import { buildGuidedShipmentCopyValues } from "@/lib/shipments/guided-copy";

type NewShipmentPageProps = {
  searchParams?: Promise<{ booking?: string; copyFrom?: string }>;
};

async function buildCopyPrefill(copyFrom: string): Promise<{
  notice?: string;
  values?: GuidedShipmentPrefillValues;
}> {
  if (!copyFrom) return {};

  const { flightLegs, parcels, shipment } = await getShipmentByTracking(copyFrom);
  if (!shipment) {
    return {
      notice: `Source shipment ${copyFrom} was not found. Start a blank shipment instead.`,
    };
  }

  return {
    notice: `Shipment details copied from ${shipment.trackingNumber}. Enter a new AWB/MAWB before creating.`,
    values: buildGuidedShipmentCopyValues({ flightLegs, parcels, shipment }),
  };
}

export default async function NewShipmentPage({ searchParams }: NewShipmentPageProps) {
  const params = await searchParams;
  const bookingId = typeof params?.booking === "string" ? params.booking.trim() : undefined;
  if (bookingId) await requireBookingStaff();
  const booking = bookingId ? await findStaffBooking(bookingId) : null;
  if (bookingId && !booking) notFound();
  if (booking && booking.status === "confirmed") redirect(`/shipments/${booking.trackingNumber}/created`);
  if (booking && (booking.status !== "in_review" || !booking.originIata || !booking.destinationIata)) {
    redirect(`/bookings/${booking.id}`);
  }
  const bookingPrefill: GuidedShipmentPrefillValues | undefined = booking ? {
    customerId: String(booking.customerId),
    serviceType: "DTD",
    trackingNumber: booking.trackingNumber,
    origin: booking.pickup.city,
    originIata: booking.originIata ?? "",
    departureIataDifferent: "yes",
    destination: booking.delivery.city,
    destinationCity: booking.delivery.city,
    destinationIata: booking.destinationIata ?? "",
    shipperName: booking.pickup.name,
    shipperPhone: booking.pickup.phone,
    shipperAddress: bookingAddressText(booking.pickup),
    receiverName: booking.delivery.name,
    receiverPhone: booking.delivery.phone,
    receiverAddress: bookingAddressText(booking.delivery),
    postalCode: booking.delivery.postalCode,
    commodity: booking.commodity,
    pieces: String(booking.pieces),
    weightKg: booking.weightKg,
    cargoType: booking.cargoType,
    deliveryInstruction: booking.handlingInstructions ?? "",
    internalNote: [`Kargo siap / Cargo ready: ${booking.readyDate}`, booking.internalNote].filter(Boolean).join("\n"),
  } : undefined;
  const copyFrom = booking ? "" : params?.copyFrom?.trim() ?? "";
  const [customers, locations, copyPrefill] = await Promise.all([
    getCustomersForSelect(),
    getCommonShipmentLocations(),
    buildCopyPrefill(copyFrom),
  ]);

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <div className="flex items-center gap-4">
        <Link href={booking ? `/bookings/${booking.id}` : "/shipments"}>
          <Button aria-label="Back to shipments" className="h-auto rounded-full p-2" type="button" variant="ghost">
            <ArrowLeft className="h-5 w-5" />
          </Button>
        </Link>
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Create Shipment</h1>
          <p className="mt-1 text-slate-500">
            Create one Ambara tracking number, CN, and optional MAWB workbook from one shipment input.
          </p>
        </div>
      </div>

      <GuidedShipmentForm
        bookingContext={booking ? {
          id: booking.id, revision: booking.revision, internationalPostalCode: booking.delivery.countryCode !== "ID",
        } : undefined}
        copyNotice={copyPrefill.notice}
        customers={customers}
        idempotencyKey={booking ? `air-booking:${booking.id}` : randomUUID()}
        initialValues={bookingPrefill ?? copyPrefill.values}
        locations={locations}
      />
    </div>
  );
}
