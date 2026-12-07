import "server-only";

import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { requirePortalUser } from "@/lib/portal-auth";
import { canCreateShipments } from "@/lib/portal-roles";
import { validateClientSession } from "@/server/legacy-api/lib/db.js";
import { verifyClientToken } from "@/server/legacy-api/lib/tokens.js";

import type { BookingLanguage } from "./core";

export const clientPortalPaths = { en: "/en/client", id: "/id/client" };

export async function getBookingClient() {
  const cookie = (await cookies()).get("ambara_client_token")?.value;
  if (!cookie) return null;
  const decoded = verifyClientToken(cookie);
  if (!decoded || typeof decoded === "string") return null;
  const session = await validateClientSession(decoded);
  const id = Number(session?.id);
  return Number.isSafeInteger(id) && id > 0 ? { id } : null;
}

export async function requireBookingClient(language: BookingLanguage) {
  if (language !== "en" && language !== "id") notFound();
  const client = await getBookingClient();
  if (!client) redirect(clientPortalPaths[language]);
  return client;
}

export async function requireBookingStaff() {
  const user = await requirePortalUser();
  if (!canCreateShipments(user)) notFound();
  return user;
}
