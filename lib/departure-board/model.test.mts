import assert from "node:assert/strict";
import test from "node:test";
import { toBoardFlight, type BoardRow } from "./model.ts";

const now = Date.parse("2026-12-14T08:00:00Z");
const active: BoardRow = {
  mawb: "603-70838795", flight_number: "UL0191", carrier_code: "UL",
  document_flight: null, document_carrier: null, document_date: null,
  origin_iata: "CMB", origin: "CMB", destination: "DEL", chargeable_weight: "220",
  pieces: 2, shipment_status: "processed", shipment_created_date: "2026-12-13",
  outcome: null, departures: null, schedules: null, synced_at: null,
};

test("a shipment flight with no MAWB document appears with its own route and weight", () => {
  const result = toBoardFlight(active, now);
  assert.equal(result?.flight, "UL191");
  assert.equal(result?.date, "");
  assert.equal(result?.chargeableWeightKg, 220);
  assert.equal(result?.status, "Awaiting DEP");
  assert.ok(result?.exceptions.includes("Flight date TBD"));
});

test("a single carrier date can confirm a matching shipment flight without a MAWB document", () => {
  const departure = {
    flight: "UL191", airport: "CMB", date: "2026-12-13", pieces: 2,
    eventTime: "01:40", scheduledTime: null, reportedActualTime: "00:45",
  };
  const result = toBoardFlight({ ...active, departures: [departure], outcome: "ok" }, now);
  assert.equal(result?.date, "2026-12-13");
  assert.equal(result?.actualTime, "00:45");
  const ambiguous = toBoardFlight({
    ...active, departures: [departure, { ...departure, date: "2026-12-14" }], outcome: "ok",
  }, now);
  assert.equal(ambiguous?.date, "");
  assert.equal(ambiguous?.status, "Awaiting DEP");
});

test("a different flight on a linked MAWB document cannot date the shipment flight", () => {
  const result = toBoardFlight({
    ...active, document_flight: "UL0365", document_carrier: "UL", document_date: "2026-12-13",
  }, now);
  assert.equal(result?.flight, "UL191");
  assert.equal(result?.date, "");
});
