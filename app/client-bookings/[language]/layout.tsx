import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Booking | Ambara Artha",
  robots: { index: false, follow: false },
};

export default async function ClientBookingLayout({ children, params }: {
  children: React.ReactNode;
  params: Promise<{ language: string }>;
}) {
  const { language } = await params;
  if (language !== "en" && language !== "id") notFound();
  return <div lang={language}>{children}</div>;
}
