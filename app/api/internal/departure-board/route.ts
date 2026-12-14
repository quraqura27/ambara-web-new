import { timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { activeBookingsQuery } from "@/lib/departure-board/bookings";
import { toBoardFlight, type BoardRow } from "@/lib/departure-board/model";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const headers = { "Cache-Control": "private, no-store" };

function authorize(request: Request) {
  const token = process.env.AMBARA_WIDGET_TOKEN?.trim();
  if (!token || token.length < 32) return false;
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from("Bearer " + token);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function GET(request: Request) {
  if (!authorize(request)) return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  try {
    const previewMawb = process.env.AMBARA_WIDGET_MAWB?.trim();
    const rows = await db.execute<BoardRow>(sql`
      SELECT booking.*, latest.outcome, successful.departures,
        successful.schedules, successful.checked_at::text AS synced_at
      FROM (${sql.raw(activeBookingsQuery)}) booking
      LEFT JOIN LATERAL (
        SELECT outcome FROM airline_tracking_checks
        WHERE mawb = regexp_replace(booking.mawb, '^([0-9]{3})[- ]?([0-9]{8})$', '\\1-\\2')
        ORDER BY checked_at DESC, id DESC LIMIT 1
      ) latest ON true
      LEFT JOIN LATERAL (
        SELECT departures, schedules, checked_at FROM airline_tracking_checks
        WHERE mawb = regexp_replace(booking.mawb, '^([0-9]{3})[- ]?([0-9]{8})$', '\\1-\\2') AND outcome = 'ok'
        ORDER BY checked_at DESC, id DESC LIMIT 1
      ) successful ON true
      ${previewMawb ? sql`WHERE booking.mawb = ${previewMawb}` : sql.empty()}
      ORDER BY booking.shipment_updated_at DESC NULLS LAST, booking.shipment_id DESC
    `);
    const now = Date.now();
    const day = 86_400_000;
    const start = new Date(now - day).toISOString().slice(0, 10);
    const end = new Date(now + 7 * day).toISOString().slice(0, 10);
    const flights = rows.rows
      .map((row) => toBoardFlight(row, now))
      .filter((flight) => flight !== null)
      .filter((flight) => previewMawb || !flight.date || (flight.date >= start && flight.date <= end));
    const sortTime = (flight: (typeof flights)[number]) => flight.scheduledAt ?? (flight.date ? flight.date + "T23:59:59Z" : "");
    flights.sort((left, right) => Number(left.status === "Cargo departed") - Number(right.status === "Cargo departed")
      || Number(!left.date) - Number(!right.date) || sortTime(left).localeCompare(sortTime(right)));
    const lastSuccessfulSync = flights.map((flight) => flight.syncedAt).filter(Boolean).sort().at(-1) ?? null;
    return Response.json({ flights: flights.slice(0, 10), lastSuccessfulSync }, { headers });
  } catch {
    return Response.json({ error: "Departure board unavailable" }, { status: 503, headers });
  }
}
