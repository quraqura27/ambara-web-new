import { randomUUID } from "node:crypto";
import Link from "next/link";

import { ClientBookingForm } from "@/components/bookings/client-booking-form";
import { requireBookingClient } from "@/lib/bookings/auth";
import { bookingCountryOptions, type BookingLanguage } from "@/lib/bookings/core";

export default async function NewClientBooking({ params }: { params: Promise<{ language: BookingLanguage }> }) {
  const { language } = await params;
  await requireBookingClient(language);
  const id = language === "id";
  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:py-12">
      <Link className="text-sm text-blue-300 hover:underline" href={`/client-bookings/${language}`}>← {id ? "Daftar booking" : "All bookings"}</Link>
      <div>
        <h1 className="text-3xl font-bold">{id ? "Buat booking" : "New booking"}</h1>
        <p className="mt-2 text-slate-400">{id ? "Air freight door-to-door. Resi dan label per koli tersedia setelah booking dikirim." : "Door-to-door air freight. Your tracking number and piece labels are available when you submit."}</p>
      </div>
      <ClientBookingForm countries={bookingCountryOptions(language)} language={language} submissionKey={randomUUID()} />
    </main>
  );
}
