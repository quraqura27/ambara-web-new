import { extractDepartures, extractSchedules, flightKey, reconcile } from "../../scripts/airline-tracking/observations.ts";

type Departures = ReturnType<typeof extractDepartures>;
type Schedules = ReturnType<typeof extractSchedules>;

export type BoardRow = {
  mawb: string;
  flight_number: string;
  carrier_code: string;
  flight_date: string;
  origin: string;
  destination: string;
  chargeable_weight: string;
  pieces: number;
  outcome: string | null;
  departures: Departures | null;
  schedules: Schedules | null;
  synced_at: string | null;
};

const stationOffsets: Record<string, string> = {
  CGK: "+07:00", DPS: "+08:00", KUL: "+08:00",
  CMB: "+05:30", DEL: "+05:30", DOH: "+03:00", BGW: "+03:00",
};

export function toBoardFlight(row: BoardRow, now: number, freshnessMs = 30 * 60_000) {
  const number = row.flight_number.trim().toUpperCase();
  const flight = flightKey(/^\d{1,4}[A-Z]?$/.test(number) ? row.carrier_code + number : number);
  if (!flight) return null;
  const date = row.flight_date;
  const airport = row.origin.trim();
  const result = reconcile(row.departures ?? [], { flight, date, airport, pieces: row.pieces });
  const schedule = row.schedules?.find((entry) => entry.flight === flight && entry.date === date && entry.airport === airport);
  const scheduledTime = schedule?.time ?? result.matches.find((entry) => entry.scheduledTime)?.scheduledTime ?? null;
  const actualTime = result.departureConfirmed
    ? result.matches.find((entry) => entry.pieces >= row.pieces && entry.reportedActualTime)?.reportedActualTime ?? null
    : null;
  const offset = stationOffsets[airport];
  const scheduledAt = scheduledTime && offset ? Date.parse(date + "T" + scheduledTime + offset) : NaN;
  const exceptions: string[] = [];
  if (result.possibleSplit) exceptions.push("Possible split");
  if (result.possibleFlightChange) exceptions.push("Possible flight change");
  if (result.possibleDelayMinutes) exceptions.push("Late departure report");
  const syncedAt = row.synced_at ? new Date(row.synced_at).toISOString() : null;
  if (!result.departureConfirmed && (!syncedAt || now - Date.parse(syncedAt) > freshnessMs || row.outcome !== "ok")) {
    exceptions.push(syncedAt ? "Tracking stale" : "Awaiting tracking");
  }
  if (!result.departureConfirmed && Number.isFinite(scheduledAt) && now >= scheduledAt) {
    exceptions.push("Departure unconfirmed");
  }

  return {
    flight, date, origin: airport, destination: row.destination.trim(), chargeableWeightKg: Number(row.chargeable_weight),
    scheduledTime, scheduledAt: Number.isFinite(scheduledAt) ? new Date(scheduledAt).toISOString() : null,
    actualTime, status: result.departureConfirmed ? "Cargo departed" : "Awaiting DEP",
    exceptions, syncedAt,
  };
}
