import { asc } from "drizzle-orm";
import Link from "next/link";

import { BookingAirportForm } from "@/components/bookings/staff-booking-forms";
import { requireBookingStaff } from "@/lib/bookings/auth";
import { bookingCountryOptions } from "@/lib/bookings/core";
import { db } from "@/lib/db";
import { airBookingAirports } from "@/lib/db/schema";

export default async function BookingAirportsPage() {
  await requireBookingStaff();
  const countries = bookingCountryOptions("en");
  const mappings = await db.select().from(airBookingAirports).orderBy(asc(airBookingAirports.countryCode), asc(airBookingAirports.cityKey));
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link className="text-sm text-blue-300 hover:underline" href="/bookings">← Client bookings</Link>
      <h1 className="text-3xl font-bold">Booking airport mappings</h1>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Add a city</h2>
        <BookingAirportForm countries={countries} />
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Mapped cities</h2>
        {mappings.map((mapping) => <BookingAirportForm countries={countries} key={`${mapping.countryCode}:${mapping.cityKey}:${mapping.iata}`} mapping={mapping} />)}
      </section>
    </div>
  );
}
