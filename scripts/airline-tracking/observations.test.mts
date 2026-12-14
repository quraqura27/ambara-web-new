import assert from "node:assert/strict";
import test from "node:test";
import { extractDepartures, flightKey, reconcile } from "./observations.ts";

test("iCargo separates a scheduled flight time from its cargo departure activity", () => {
  const events = extractDepartures("603", [
    "DEPARTURE",
    "Departed 2 pcs 214 kg in BULK on UL-0365 , 11 Dec 2026 14:35 (S) at CGK",
    "CGK", "•", "11 Dec 2026, 17:52:00",
  ].join("\n"));
  assert.equal(events.length, 1);
  assert.equal(events[0].reportedActualTime, null);
  assert.equal(events[0].eventTime, "17:52:00");
  assert.equal(reconcile(events, { flight: flightKey("UL0365"), date: "2026-12-11", airport: "CGK", pieces: 2 }).departureConfirmed, true);
});

test("duplicate departure events do not make up missing pieces or match another date", () => {
  const report = [
    "19:44 CGK Tue, 24 Nov 2026",
    "Departed from Soekarno-Hatta International Airport",
    "Handling Package : 2 Piece(s) | 217kg",
    "KL810, 2026-11-24",
    "Flight Departed",
    "STD: 1930, STA: 2230",
  ].join("\n");
  const events = extractDepartures("232", report + "\n" + report.replace("19:44", "19:49"));
  const booking = { flight: "KL810", date: "2026-11-24", airport: "CGK", pieces: 4 };
  assert.equal(events.length, 2);
  assert.equal(reconcile(events, booking).departureConfirmed, false);
  assert.equal(reconcile(events, booking).possibleSplit, true);
  assert.equal(reconcile(events, { ...booking, date: "2026-11-25" }).matches.length, 0);
  assert.equal(reconcile(events, { ...booking, flight: "MH810" }).possibleFlightChange, true);
  assert.equal(reconcile(events, booking).possibleDelayMinutes, 14);
});
