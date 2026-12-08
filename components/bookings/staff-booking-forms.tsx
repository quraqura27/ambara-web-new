"use client";

import Link from "next/link";
import { useActionState } from "react";

import { reviewAirBooking, saveBookingAirport } from "@/actions/bookings";
import type { AirBooking } from "@/lib/bookings/data";
import { maxBookingPieces } from "@/lib/bookings/core";

import { bookingButtonClass, bookingInputClass, bookingLinkClass, bookingPanelClass } from "./styles";

export function BookingReviewForm({ booking, shipmentHref }: {
  booking: Pick<AirBooking, "id" | "revision" | "originIata" | "destinationIata" | "pieces" | "internalNote">;
  shipmentHref?: string;
}) {
  const [state, action, pending] = useActionState(reviewAirBooking.bind(null, booking.id), {});
  return (
    <form action={action} className={`${bookingPanelClass} space-y-4`} key={booking.revision}>
      <h2 className="font-semibold">Staff review</h2>
      <input name="revision" type="hidden" value={booking.revision} />
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="grid gap-2 text-sm">Origin IATA <input className={bookingInputClass} defaultValue={booking.originIata ?? ""} maxLength={3} name="originIata" /></label>
        <label className="grid gap-2 text-sm">Destination IATA <input className={bookingInputClass} defaultValue={booking.destinationIata ?? ""} maxLength={3} name="destinationIata" /></label>
        <label className="grid gap-2 text-sm">Pieces <input className={bookingInputClass} defaultValue={booking.pieces} min={1} max={maxBookingPieces} name="pieces" type="number" required /></label>
      </div>
      <label className="grid gap-2 text-sm">Internal note <textarea className={bookingInputClass} defaultValue={booking.internalNote ?? ""} maxLength={2000} name="internalNote" rows={2} /></label>
      <div className="flex flex-wrap items-center gap-2">
        <button className={shipmentHref ? bookingLinkClass : bookingButtonClass} disabled={pending} name="intent" type="submit" value="review">
          {pending ? "Saving…" : "Save review"}
        </button>
        {shipmentHref && !pending && (
          <Link className={bookingButtonClass} href={shipmentHref}>Continue to shipment</Link>
        )}
      </div>
      {!shipmentHref && (
        <p className="text-sm text-slate-400">Save the review with both airport codes to continue to the shipment form.</p>
      )}
      {state.success && <p className="text-sm text-emerald-300" role="status">{state.success}</p>}
      <details className="border-t border-slate-800 pt-3">
        <summary className="cursor-pointer text-sm text-rose-200">Reject booking</summary>
        <label className="my-3 grid gap-2 text-sm">Reason visible to the client <textarea className={bookingInputClass} maxLength={500} name="rejectionReason" rows={2} /></label>
        <button className={bookingLinkClass} disabled={pending} formNoValidate name="intent" type="submit" value="reject">Reject booking</button>
      </details>
      {state.error && <p className="text-sm text-rose-300" role="alert">{state.error}</p>}
    </form>
  );
}

export function BookingAirportForm({ countries, mapping }: {
  countries: { code: string; name: string }[];
  mapping?: { countryCode: string; city: string; iata: string };
}) {
  const [state, action, pending] = useActionState(saveBookingAirport, {});
  return (
    <form action={action} className={`${bookingPanelClass} space-y-3`}>
      <div className="grid items-end gap-3 sm:grid-cols-3">
        <label className="grid gap-2 text-sm">Country
          {mapping ? (
            <><input name="countryCode" type="hidden" value={mapping.countryCode} /><span className="pb-2">{countries.find(({ code }) => code === mapping.countryCode)?.name}</span></>
          ) : (
            <select className={bookingInputClass} defaultValue="ID" name="countryCode" required>
              {countries.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
            </select>
          )}
        </label>
        <label className="grid gap-2 text-sm">City <input className={bookingInputClass} defaultValue={mapping?.city} maxLength={100} name="city" readOnly={Boolean(mapping)} required /></label>
        <label className="grid gap-2 text-sm">Main airport IATA <input className={bookingInputClass} defaultValue={mapping?.iata} maxLength={3} name="iata" required /></label>
      </div>
      <div className="flex gap-2">
        <button className={bookingButtonClass} disabled={pending} name="intent" type="submit" value="save">{mapping ? "Update mapping" : "Save mapping"}</button>
        {mapping && <button className={bookingLinkClass} disabled={pending} formNoValidate name="intent" type="submit" value="remove">Remove mapping</button>}
      </div>
      {state.error && <p className="text-sm text-rose-300" role="alert">{state.error}</p>}
      {state.success && <p className="text-sm text-emerald-300" role="status">{state.success}</p>}
    </form>
  );
}
