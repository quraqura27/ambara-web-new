import { flightKey } from "../../scripts/airline-tracking/observations.ts";

export const activeBookingsQuery = `
  SELECT COALESCE(NULLIF(btrim(s.mawb), ''), m.mawb_number) AS mawb,
    COALESCE(f.airline_designator || f.flight_number || COALESCE(f.operational_suffix, ''), m.flight_number) AS flight_number,
    COALESCE(f.airline_designator, m.carrier_code, '') AS carrier_code,
    m.flight_number AS document_flight, m.carrier_code AS document_carrier, m.flight_date::text AS document_date,
    COALESCE(NULLIF(btrim(s.origin_iata), ''), NULLIF(btrim(m.origin_iata), ''),
      substring(upper(btrim(s.origin)) from '^([A-Z]{3})$'),
      substring(upper(btrim(s.origin)) from '[(]([A-Z]{3})[)]')) AS origin_iata,
    COALESCE(NULLIF(btrim(s.origin_iata), ''), NULLIF(btrim(m.origin_iata), ''), s.origin) AS origin,
    COALESCE(NULLIF(btrim(s.destination_iata), ''), NULLIF(btrim(m.destination_iata), ''), s.destination) AS destination,
    COALESCE(s.chargeable_weight, m.chargeable_weight) AS chargeable_weight,
    COALESCE(m.pieces, s.total_pcs) AS pieces, s.status AS shipment_status,
    s.created_at::date::text AS shipment_created_date, s.updated_at AS shipment_updated_at, s.id AS shipment_id
  FROM shipments s
  LEFT JOIN LATERAL (
    SELECT airline_designator, flight_number, operational_suffix
    FROM shipment_flight_legs WHERE shipment_id = s.id ORDER BY sequence LIMIT 1
  ) f ON true
  LEFT JOIN LATERAL (
    SELECT d.mawb_number, d.flight_number, d.carrier_code, d.flight_date,
      d.origin_iata, d.destination_iata, d.chargeable_weight, d.pieces
    FROM mawb_shipment_links l JOIN mawb_documents d ON d.id = l.mawb_document_id
    WHERE l.shipment_id = s.id AND (NULLIF(btrim(s.mawb), '') IS NULL
      OR regexp_replace(d.mawb_number, '[[:space:]-]', '', 'g') = regexp_replace(s.mawb, '[[:space:]-]', '', 'g'))
    ORDER BY d.flight_date DESC NULLS LAST, d.id DESC LIMIT 1
  ) m ON true
  WHERE s.voided_at IS NULL AND s.status NOT IN ('delivered', 'cancelled')
    AND (f.flight_number IS NOT NULL OR m.flight_number IS NOT NULL)
    AND COALESCE(NULLIF(btrim(s.mawb), ''), m.mawb_number) IS NOT NULL
`;

export type ActiveBooking = {
  mawb: string;
  flight_number: string;
  carrier_code: string;
  document_flight: string | null;
  document_carrier: string | null;
  document_date: string | null;
  origin_iata: string | null;
  origin: string;
  destination: string;
  chargeable_weight: string | null;
  pieces: number | null;
  shipment_status: string;
  shipment_created_date: string | null;
};

function normalizeFlight(number: string | null, carrier: string | null) {
  const value = number?.trim().toUpperCase() ?? "";
  return flightKey(/^\d{1,4}[A-Z]?$/.test(value) ? (carrier ?? "") + value : value);
}

export function bookedFlight(row: ActiveBooking) {
  const flight = normalizeFlight(row.flight_number, row.carrier_code);
  const documentFlight = normalizeFlight(row.document_flight, row.document_carrier);
  return { flight, date: flight && flight === documentFlight ? row.document_date : null };
}

export function resolveFlightDate(
  booking: { flight: string | null; date: string | null; airport: string | null; createdDate: string | null },
  observations: ReadonlyArray<{ flight: string | null; date: string; airport: string }>,
) {
  if (booking.date) return booking.date;
  if (!booking.flight || !booking.airport || !booking.createdDate) return null;
  const created = Date.parse(booking.createdDate);
  if (!Number.isFinite(created)) return null;
  const earliest = new Date(created - 86_400_000).toISOString().slice(0, 10);
  const matchingDates = new Set(observations
    .filter((entry) => entry.flight === booking.flight && entry.airport === booking.airport && entry.date >= earliest)
    .map((entry) => entry.date));
  return matchingDates.size === 1 ? [...matchingDates][0] : null;
}
