import { GetObjectCommand } from "@aws-sdk/client-s3";
import { and, eq } from "drizzle-orm";
import type { NextRequest } from "next/server";

import { getBookingClient } from "@/lib/bookings/auth";
import { isBookingUuid } from "@/lib/bookings/core";
import { db } from "@/lib/db";
import { airBookingAttachments, airBookings } from "@/lib/db/schema";
import { getPortalUser } from "@/lib/portal-auth";
import { canCreateShipments } from "@/lib/portal-roles";
import { getR2BucketName, getR2Client } from "@/lib/r2";

const privateHeaders = { "Cache-Control": "private, no-store" };

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const staff = request.nextUrl.searchParams.get("staff") === "1";
  const client = staff ? null : await getBookingClient();
  const permitted = staff ? canCreateShipments(await getPortalUser()) : Boolean(client);
  if (!permitted || !isBookingUuid(id)) return new Response(null, { status: 404, headers: privateHeaders });

  const [file] = await db.select({
    objectKey: airBookingAttachments.objectKey,
    mimeType: airBookingAttachments.mimeType,
    fileName: airBookingAttachments.fileName,
  }).from(airBookingAttachments).innerJoin(airBookings, eq(airBookings.id, airBookingAttachments.bookingId))
    .where(and(eq(airBookingAttachments.id, id), client ? eq(airBookings.customerId, client.id) : undefined)).limit(1);
  if (!file) return new Response(null, { status: 404, headers: privateHeaders });

  try {
    const object = await getR2Client().send(new GetObjectCommand({ Bucket: getR2BucketName(), Key: file.objectKey }));
    if (!object.Body) return new Response(null, { status: 404, headers: privateHeaders });
    const escapedName = encodeURIComponent(file.fileName.toWellFormed()).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16)}`);
    return new Response(object.Body.transformToWebStream(), {
      headers: {
        ...privateHeaders,
        "Content-Type": file.mimeType,
        "Content-Disposition": `attachment; filename*=UTF-8''${escapedName}`,
      },
    });
  } catch {
    return new Response(null, { status: 503, headers: privateHeaders });
  }
}
