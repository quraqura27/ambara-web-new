import assert from "node:assert/strict";
import test from "node:test";

import { expandShipmentToConsignmentNoteLabels } from "../consignment-notes/label.ts";
import { isDomesticBooking, normalizeBookingCity, parseBookingForm } from "./core.ts";

function bookingForm() {
  const form = new FormData();
  const values = {
    submissionKey: "ac4f69f3-37fb-4115-8c36-2c2fce744950",
    pickupName: "Pickup contact",
    pickupPhone: "0812 3456 7890",
    pickupAddress: "Pickup street",
    pickupCity: "Jakarta",
    pickupCountry: "ID",
    pickupPostalCode: "10110",
    deliveryName: "Receiving contact",
    deliveryPhone: "+44 (20) 1234 5678",
    deliveryAddress: "Delivery street",
    deliveryCity: "London",
    deliveryCountry: "GB",
    deliveryPostalCode: "SW1A 1AA",
    readyDate: "2027-04-20",
    commodity: "Textiles",
    cargoType: "general",
    pieces: "3",
    weightKg: "10",
    lengthCm: "20",
    widthCm: "30",
    heightCm: "40",
  };
  for (const [name, value] of Object.entries(values)) form.set(name, value);
  return form;
}

test("booking accepts international postal codes and normalizes phone numbers by country", () => {
  const { data, fields } = parseBookingForm(bookingForm());
  assert.deepEqual(fields, {});
  assert.equal(data.delivery.postalCode, "SW1A 1AA");
  assert.equal(data.delivery.phone, "+442012345678");
  assert.equal(data.pickup.phone, "+6281234567890");
  assert.equal(isDomesticBooking(data.pickup, data.delivery), false);
  assert.equal(normalizeBookingCity("  New   York "), "new york");
});

test("booking rejects invalid postal codes, calendar dates, and excessive piece counts", () => {
  const form = bookingForm();
  form.set("pickupPostalCode", "123456");
  form.set("readyDate", "2027-02-30");
  form.set("pieces", "1000");
  assert.deepEqual(Object.keys(parseBookingForm(form).fields).sort(), ["pickupPostalCode", "pieces", "readyDate"]);
});

test("a reserved CN uses the existing barcode format when a new piece count is printed", () => {
  const tracking = "AA26-ABCD-EFGH";
  const original = expandShipmentToConsignmentNoteLabels({ internalTrackingNo: tracking, totalPcs: 3 });
  const corrected = expandShipmentToConsignmentNoteLabels({ internalTrackingNo: tracking, totalPcs: 4 });
  assert.equal(original[2].barcodeContent, `${tracking}-003-003`);
  assert.equal(corrected[3].barcodeContent, `${tracking}-004-004`);
  assert.equal(corrected[0].trackingNo, original[0].trackingNo);
});
