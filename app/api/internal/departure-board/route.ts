import { timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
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
      SELECT m.mawb_number AS mawb, m.flight_number, m.carrier_code, m.flight_date::text,
        m.origin_iata AS origin, CASE WHEN m.routing_to_1 ~ '^[A-Z]{3}$' THEN m.routing_to_1 ELSE m.destination_iata END AS destination,
        m.chargeable_weight, m.pieces, latest.outcome, successful.departures,
        successful.schedules, successful.checked_at::text AS synced_at
      FROM mawb_documents m
      LEFT JOIN LATERAL (
        SELECT outcome FROM airline_tracking_checks
        WHERE mawb = m.awb_prefix || '-' || m.awb_serial
        ORDER BY checked_at DESC, id DESC LIMIT 1
      ) latest ON true
      LEFT JOIN LATERAL (
        SELECT departures, schedules, checked_at FROM airline_tracking_checks
        WHERE mawb = m.awb_prefix || '-' || m.awb_serial AND outcome = 'ok'
        ORDER BY checked_at DESC, id DESC LIMIT 1
      ) successful ON true
      WHERE m.flight_number IS NOT NULL
        ${previewMawb
          ? sql`AND m.mawb_number = ${previewMawb}`
          : sql`AND m.flight_date BETWEEN current_date - 1 AND current_date + 7`}
        AND EXISTS (
          SELECT 1 FROM mawb_shipment_links l JOIN shipments s ON s.id = l.shipment_id
          WHERE l.mawb_document_id = m.id AND s.voided_at IS NULL
            AND s.status NOT IN ('delivered', 'cancelled')
        )
      ORDER BY m.flight_date, m.id DESC
    `);
    const now = Date.now();
    const flights = rows.rows.map((row) => toBoardFlight(row, now)).filter((flight) => flight !== null);
    flights.sort((left, right) => Number(left.status === "Cargo departed") - Number(right.status === "Cargo departed")
      || (left.scheduledAt ?? left.date + "T23:59:59Z").localeCompare(right.scheduledAt ?? right.date + "T23:59:59Z"));
    const lastSuccessfulSync = flights.map((flight) => flight.syncedAt).filter(Boolean).sort().at(-1) ?? null;
    return Response.json({ flights: flights.slice(0, 10), lastSuccessfulSync }, { headers });
  } catch {
    return Response.json({ error: "Departure board unavailable" }, { status: 503, headers });
  }
}
