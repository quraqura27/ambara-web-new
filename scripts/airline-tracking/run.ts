import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Pool, type PoolClient } from "@neondatabase/serverless";
import { resolveAirWaybill } from "../../lib/airlines/core.ts";
import { getRuntimeDatabaseUrl } from "../../lib/db/env.ts";
import { extractDepartures, extractSchedules, reconcile } from "./observations.ts";

import { activeBookingsQuery, bookedFlight, resolveFlightDate, type ActiveBooking } from "../../lib/departure-board/bookings.ts";

const carriers = new Set(["157", "603", "232"]);
const adapter = fileURLToPath(new URL("./providers.py", import.meta.url));
const execute = promisify(execFile);

async function inTransaction(pool: Pool, work: (client: PoolClient) => Promise<void>) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await work(client);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function main() {
  const onlyArg = process.argv.find((arg) => arg.startsWith("--mawb="));
  const only = onlyArg ? resolveAirWaybill(onlyArg.slice("--mawb=".length)).canonicalNumber : null;
  const interval = Number(process.env.AMBARA_TRACKING_INTERVAL_MINUTES ?? 15);
  if (!Number.isInteger(interval) || interval < 10) throw new Error("Invalid tracking interval.");
  const pool = new Pool({ connectionString: getRuntimeDatabaseUrl(), max: 1, connectionTimeoutMillis: 15000 });
  try {
    const { rows } = await pool.query<ActiveBooking>(activeBookingsQuery);
    const groups = new Map<string, Array<{ flight: string; date: string | null; airport: string | null; pieces: number | null; createdDate: string | null }>>();
    for (const row of rows) {
      try {
        const awb = resolveAirWaybill(row.mawb);
        const { flight, date } = bookedFlight(row);
        if ((!only || awb.canonicalNumber === only) && carriers.has(awb.prefix) && flight) {
          const booking = { flight, date, airport: row.origin_iata, pieces: row.pieces, createdDate: row.shipment_created_date };
          groups.set(awb.canonicalNumber, [...(groups.get(awb.canonicalNumber) ?? []), booking]);
        }
      } catch {
        // Invalid legacy AWBs cannot be submitted to provider forms.
      }
    }
    console.log(JSON.stringify({ activeCandidates: rows.length, eligibleMawbs: groups.size }));
    if (!process.argv.includes("--record")) return;

    for (const [mawb, bookings] of groups) {
      const prefix = mawb.slice(0, 3);
      const assess = (events: ReturnType<typeof extractDepartures>, schedules: ReturnType<typeof extractSchedules>) =>
        bookings.map((booking) => reconcile(events, {
          flight: booking.flight, date: resolveFlightDate(booking, [...events, ...schedules]),
          airport: booking.airport, pieces: booking.pieces,
        }));
      await inTransaction(pool, async (transaction) => {
        const { rows: [lock] } = await transaction.query("SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0)) AS acquired", ["ambara-tracking-" + prefix]);
        if (!lock.acquired) return;
        const { rows: [paused] } = await transaction.query(`
          SELECT id FROM airline_tracking_checks
          WHERE left(mawb, 3) = $1 AND outcome <> 'ok'
            AND retry_after > now() LIMIT 1
        `, [prefix]);
        if (paused) return;
        const { rows: [last] } = await transaction.query(`
          SELECT outcome, departures, schedules, checked_at > now() - make_interval(mins => $1::integer) AS fresh
          FROM airline_tracking_checks WHERE mawb = $2
          ORDER BY checked_at DESC, id DESC LIMIT 1
        `, [interval, mawb]);
        if (last?.fresh || (last?.outcome === "ok" && assess(last.departures, last.schedules).every((result) => result.departureConfirmed))) return;
        let outcome = "unavailable";
        let retrySeconds = 7200;
        let departures: ReturnType<typeof extractDepartures> = [];
        let schedules: ReturnType<typeof extractSchedules> = [];
        try {
          const { stdout } = await execute(process.env.AMBARA_TRACKING_PYTHON ?? "python3", [adapter, mawb], {
            timeout: 90000,
            env: Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.includes("DATABASE"))),
          });
          const response = JSON.parse(stdout);
          if (response.status === "restricted") {
            outcome = "restricted";
            if (Number.isSafeInteger(response.retry_after_seconds)) {
              retrySeconds = Math.max(retrySeconds, response.retry_after_seconds);
            }
          }
          if (response.status === "ok") {
            departures = extractDepartures(prefix, response.report);
            schedules = extractSchedules(prefix, response.report);
            outcome = "ok";
          }
        } catch {
          // Keep connection strings and browser diagnostics out of operational output.
        }
        await transaction.query(`
          INSERT INTO airline_tracking_checks (mawb, outcome, departures, schedules, retry_after)
          VALUES ($1, $2, $3::jsonb, $4::jsonb,
            CASE WHEN $2 <> 'ok' THEN now() + make_interval(secs => $5::double precision) END)
        `, [mawb, outcome, JSON.stringify(departures), JSON.stringify(schedules), retrySeconds]);
        console.log(JSON.stringify({ mawb, outcome, stale: outcome !== "ok", bookings: assess(departures, schedules) }));
      });
    }
  } finally {
    await pool.end();
  }
}

main().catch(() => {
  console.error("Airline tracking could not run. Check the database binding and migration state.");
  process.exitCode = 1;
});
