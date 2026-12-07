"use server";

import { randomUUID } from "node:crypto";
import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { validateBookingDirectoryAddresses } from "@/lib/bookings/address-directory-server";
import { resolveAirportByIata } from "@/lib/airports/core";
import { requireBookingClient, requireBookingStaff } from "@/lib/bookings/auth";
import {
  bookingFormText,
  isBookingCountry,
  isBookingPieceCount,
  isBookingUuid,
  maxBookingFileBytes,
  maxBookingFiles,
  normalizeBookingCity,
  parseBookingForm,
  type BookingLanguage,
} from "@/lib/bookings/core";
import { findBookingAirportSuggestions } from "@/lib/bookings/data";
import { db } from "@/lib/db";
import { airBookingAirports, airBookingAttachments, airBookings } from "@/lib/db/schema";
import { validateDocumentFile } from "@/lib/documents/core";
import { getR2BucketName, getR2Client } from "@/lib/r2";
import { generateAmbaraTrackingNumber } from "@/lib/vendor-tracking/core";

export type BookingSubmitState = { error?: "fields" | "files" | "save"; fields?: Record<string, string> };
export type BookingStaffState = { error?: string; success?: string };

function uniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  if ("code" in error && error.code === "23505") return true;
  return "cause" in error && uniqueViolation(error.cause);
}

export async function submitAirBooking(
  language: BookingLanguage,
  _state: BookingSubmitState,
  form: FormData,
): Promise<BookingSubmitState> {
  const locale = language === "id" ? "id" : "en";
  const client = await requireBookingClient(locale);
  const submissionKey = bookingFormText(form, "submissionKey");
  if (!isBookingUuid(submissionKey)) return { error: "fields" };
  const findSubmitted = async () => {
    const [found] = await db.select({ id: airBookings.id, trackingNumber: airBookings.trackingNumber }).from(airBookings)
      .where(and(eq(airBookings.customerId, client.id), eq(airBookings.submissionKey, submissionKey))).limit(1);
    return found;
  };

  let submitted: Awaited<ReturnType<typeof findSubmitted>>;
  try {
    submitted = await findSubmitted();
  } catch {
    return { error: "save" };
  }
  if (submitted) redirect(`/client-bookings/${locale}/${submitted.trackingNumber}`);
  const { data, fields } = parseBookingForm(form);
  if (Object.keys(fields).length) return { error: "fields", fields };
  try {
    const [pickup, delivery] = await validateBookingDirectoryAddresses(data.pickup, data.delivery);
    if (!pickup || !delivery) {
      return { error: "fields", fields: {
        ...(!pickup ? { pickupCity: "invalid" } : {}),
        ...(!delivery ? { deliveryCity: "invalid" } : {}),
      } };
    }
    data.pickup = pickup;
    data.delivery = delivery;
  } catch {
    return { error: "save" };
  }

  // An untouched file input can arrive as an empty multipart blob.
  const files = form.getAll("attachments").filter((value): value is File => (
    typeof value !== "string" && Boolean(value.name) &&
    (value.size > 0 || (value.name !== "blob" && value.type !== "application/octet-stream"))
  ));
  if (files.length > maxBookingFiles || files.reduce((sum, file) => sum + file.size, 0) > maxBookingFileBytes) {
    return { error: "files" };
  }
  const bookingId = randomUUID();
  let uploads: Array<{ bytes: Uint8Array; objectKey: string; fileName: string; mimeType: string; fileSize: number }>;
  try {
    uploads = await Promise.all(files.map(async (file) => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const validated = validateDocumentFile({ bytes, fileName: file.name, mimeType: file.type, size: file.size });
      return { ...validated, bytes, fileSize: file.size, objectKey: `booking-attachments/${bookingId}/${randomUUID()}` };
    }));
  } catch {
    return { error: "files" };
  }

  const uploadedKeys: string[] = [];
  async function cleanUploads() {
    const outcomes = await Promise.allSettled(uploadedKeys.map((key) =>
      getR2Client().send(new DeleteObjectCommand({ Bucket: getR2BucketName(), Key: key })),
    ));
    if (outcomes.some((outcome) => outcome.status === "rejected")) {
      console.error("Failed to clean up uncommitted booking attachments", bookingId);
    }
  }

  let result: string | undefined;
  let canCleanUploads = true;
  try {
    const airports = await findBookingAirportSuggestions(data.pickup, data.delivery);
    for (const upload of uploads) {
      const r2 = getR2Client();
      const bucket = getR2BucketName();
      uploadedKeys.push(upload.objectKey);
      await r2.send(new PutObjectCommand({
        Bucket: bucket, Key: upload.objectKey, Body: upload.bytes, ContentType: upload.mimeType,
      }));
    }
    for (let attempt = 0; attempt < 20; attempt++) {
      const trackingNumber = generateAmbaraTrackingNumber();
      const booking = db.insert(airBookings).values({
        ...data, ...airports, trackingNumber, id: bookingId, customerId: client.id, originalPieces: data.pieces,
      });
      try {
        if (uploads.length) {
          await db.batch([booking, db.insert(airBookingAttachments).values(uploads.map((upload) => ({
            bookingId, objectKey: upload.objectKey, fileName: upload.fileName, mimeType: upload.mimeType, fileSize: upload.fileSize,
          })))]);
        } else {
          await booking;
        }
        result = trackingNumber;
        canCleanUploads = false;
        break;
      } catch (error) {
        if (!uniqueViolation(error)) {
          // If the database response was interrupted, the transaction may have committed.
          canCleanUploads = false;
          const recovered = await findSubmitted();
          if (recovered) {
            result = recovered.trackingNumber;
            canCleanUploads = recovered.id !== bookingId;
            break;
          }
          canCleanUploads = true;
          throw error;
        }
        result = (await findSubmitted())?.trackingNumber;
        if (result) break;
      }
    }
  } catch {
    console.error("Client booking could not be saved", bookingId);
  }
  if (canCleanUploads) await cleanUploads();
  if (!result) return { error: "save" };
  redirect(`/client-bookings/${locale}/${result}`);
}

export async function reviewAirBooking(
  id: string,
  _state: BookingStaffState,
  form: FormData,
): Promise<BookingStaffState> {
  await requireBookingStaff();
  if (!isBookingUuid(id)) return { error: "Booking not found." };
  const revision = Number(bookingFormText(form, "revision"));
  const intent = bookingFormText(form, "intent");
  if (!Number.isSafeInteger(revision) || revision < 1 || !["review", "reject"].includes(intent)) {
    return { error: "Reload the booking before saving." };
  }
  const internalNote = bookingFormText(form, "internalNote");
  const rejectionReason = bookingFormText(form, "rejectionReason");
  if (internalNote.length > 2000) return { error: "Keep internal notes within 2,000 characters." };
  if (intent === "reject" && (!rejectionReason || rejectionReason.length > 500)) {
    return { error: "Enter a reason of up to 500 characters for the client." };
  }
  const originIata = bookingFormText(form, "originIata").toUpperCase();
  const destinationIata = bookingFormText(form, "destinationIata").toUpperCase();
  const pieces = Number(bookingFormText(form, "pieces"));
  if (intent === "review" && (
    (originIata && !resolveAirportByIata(originIata)) ||
    (destinationIata && !resolveAirportByIata(destinationIata)) ||
    !isBookingPieceCount(pieces)
  )) return { error: "Use known IATA codes and a piece count from 1 to 999." };

  const [booking] = await db.select({ labelVersion: airBookings.labelVersion, pieces: airBookings.pieces })
    .from(airBookings).where(and(eq(airBookings.id, id), eq(airBookings.revision, revision))).limit(1);
  if (!booking) return { error: "Another user changed this booking. Reload and try again." };
  const [saved] = await db.update(airBookings).set({
    updatedAt: new Date(),
    revision: revision + 1,
    internalNote: internalNote || null,
    ...(intent === "reject"
      ? { status: "rejected", rejectionReason }
      : {
          status: "in_review",
          originIata: originIata || null,
          destinationIata: destinationIata || null,
          pieces,
          labelVersion: booking.labelVersion + Number(pieces !== booking.pieces),
        }),
  }).where(and(eq(airBookings.id, id), eq(airBookings.revision, revision), inArray(airBookings.status, ["submitted", "in_review"])))
    .returning({ id: airBookings.id });
  if (!saved) return { error: "This booking was already updated or closed. Reload and try again." };
  revalidatePath("/bookings");
  revalidatePath(`/bookings/${id}`);
  return { success: intent === "reject" ? "Booking rejected." : "Review saved." };
}

export async function saveBookingAirport(_state: BookingStaffState, form: FormData): Promise<BookingStaffState> {
  await requireBookingStaff();
  const countryCode = bookingFormText(form, "countryCode").toUpperCase();
  const city = bookingFormText(form, "city");
  const cityKey = normalizeBookingCity(city);
  const iata = bookingFormText(form, "iata").toUpperCase();
  const intent = bookingFormText(form, "intent");
  if (!isBookingCountry(countryCode) || !cityKey || city.length > 100) return { error: "Enter a country and city." };
  if (intent === "remove") {
    await db.delete(airBookingAirports).where(and(eq(airBookingAirports.countryCode, countryCode), eq(airBookingAirports.cityKey, cityKey)));
  } else {
    if (!resolveAirportByIata(iata)) return { error: "Enter a known three-letter IATA code." };
    await db.insert(airBookingAirports).values({ countryCode, cityKey, city, iata }).onConflictDoUpdate({
      target: [airBookingAirports.countryCode, airBookingAirports.cityKey],
      set: { city, iata },
    });
  }
  revalidatePath("/bookings/airports");
  return { success: intent === "remove" ? "Mapping removed." : "Mapping saved." };
}
