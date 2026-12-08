import "server-only";

import { and, asc, desc, eq, ilike, inArray } from "drizzle-orm";

import { expandShipmentToConsignmentNoteLabels } from "@/lib/consignment-notes/label";
import { consignmentNoteShipmentFields } from "@/lib/consignment-notes/database";
import { db } from "@/lib/db";
import { airBookingAirports, airBookingAttachments, airBookings, customers, shipments } from "@/lib/db/schema";

import { bookingAddressText, bookingAirportCityKeys, isBookingTrackingNumber, isBookingUuid, type BookingAddress, type BookingStatus } from "./core";

export type AirBooking = typeof airBookings.$inferSelect;

export function listClientBookings(customerId: number, page: number) {
  return db.select({
    trackingNumber: airBookings.trackingNumber,
    status: airBookings.status,
    pickup: airBookings.pickup,
    delivery: airBookings.delivery,
    createdAt: airBookings.createdAt,
  }).from(airBookings).where(eq(airBookings.customerId, customerId))
    .orderBy(desc(airBookings.createdAt), desc(airBookings.id)).offset((page - 1) * 25).limit(26);
}

export function listStaffBookings(status: BookingStatus | undefined, reference: string, page: number) {
  return db.select({
    id: airBookings.id,
    trackingNumber: airBookings.trackingNumber,
    status: airBookings.status,
    pickup: airBookings.pickup,
    delivery: airBookings.delivery,
    readyDate: airBookings.readyDate,
    customerName: customers.fullName,
    companyName: customers.companyName,
  }).from(airBookings).innerJoin(customers, eq(customers.id, airBookings.customerId))
    .where(and(
      status ? eq(airBookings.status, status) : undefined,
      reference ? ilike(airBookings.trackingNumber, `%${reference.replace(/[\\%_]/g, "\\$&")}%`) : undefined,
    )).orderBy(desc(airBookings.createdAt), desc(airBookings.id)).offset((page - 1) * 25).limit(26);
}

export async function findClientBooking(number: string, customerId: number) {
  const normalized = number.trim().toUpperCase();
  if (!isBookingTrackingNumber(normalized)) return null;
  const [booking] = await db.select().from(airBookings)
    .where(and(eq(airBookings.trackingNumber, normalized), eq(airBookings.customerId, customerId))).limit(1);
  return booking ?? null;
}

export async function findClientBookingShipmentId(booking: AirBooking) {
  if (booking.status !== "confirmed") return null;
  const [shipment] = await db.select({ id: shipments.id }).from(shipments)
    .where(and(eq(shipments.airBookingId, booking.id), eq(shipments.customerId, booking.customerId))).limit(1);
  return shipment?.id ?? null;
}

export async function findStaffBooking(id: string) {
  if (!isBookingUuid(id)) return null;
  const [booking] = await db.select().from(airBookings).where(eq(airBookings.id, id)).limit(1);
  return booking ?? null;
}

export function getBookingAttachments(bookingId: string) {
  return db.select({ id: airBookingAttachments.id, fileName: airBookingAttachments.fileName })
    .from(airBookingAttachments).where(eq(airBookingAttachments.bookingId, bookingId))
    .orderBy(asc(airBookingAttachments.fileName), asc(airBookingAttachments.id));
}

export async function findBookingAirportSuggestions(pickup: BookingAddress, delivery: BookingAddress) {
  const mappings = await db.select().from(airBookingAirports)
    .where(and(
      inArray(airBookingAirports.countryCode, [pickup.countryCode, delivery.countryCode]),
      inArray(airBookingAirports.cityKey, Array.from(new Set([...bookingAirportCityKeys(pickup), ...bookingAirportCityKeys(delivery)]))),
    ));
  function airportFor(address: BookingAddress) {
    const byCityKey = new Map(mappings.filter((row) => row.countryCode === address.countryCode).map((row) => [row.cityKey, row.iata]));
    return bookingAirportCityKeys(address).map((key) => byCityKey.get(key)).find(Boolean) ?? null;
  }
  return { originIata: airportFor(pickup), destinationIata: airportFor(delivery) };
}

export async function getBookingPrintLabels(booking: AirBooking) {
  if (booking.status === "rejected") return null;
  if (booking.status === "confirmed") {
    const [shipment] = await db.select(consignmentNoteShipmentFields).from(shipments)
      .where(and(eq(shipments.airBookingId, booking.id), eq(shipments.customerId, booking.customerId))).limit(1);
    return shipment ? expandShipmentToConsignmentNoteLabels(shipment) : null;
  }
  return expandShipmentToConsignmentNoteLabels({
    internalTrackingNo: booking.trackingNumber,
    serviceType: "DTD",
    origin: booking.pickup.city,
    originIata: booking.originIata,
    destination: booking.delivery.city,
    destinationIata: booking.destinationIata,
    shipperName: booking.pickup.name,
    shipperAddress: bookingAddressText(booking.pickup),
    shipperPhone: booking.pickup.phone,
    consigneeName: booking.delivery.name,
    consigneeAddress: bookingAddressText(booking.delivery),
    consigneePhone: booking.delivery.phone,
    commodity: booking.commodity,
    totalPcs: booking.pieces,
    weightKg: booking.weightKg,
    createdAt: booking.createdAt,
  });
}
