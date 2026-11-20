"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { signIn } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { recordAudit } from "@/lib/audit";
import { googleEnabled } from "@/lib/google-config";
import { LINK_COOKIE, LINK_TTL_MS, signLinkState } from "@/lib/link-state";
import { unlinkGoogle } from "@/lib/google-auth";

/**
 * Starts the Google flow in "link" mode: a signed, short-lived, httpOnly cookie says "link the
 * Google account that comes back to THIS person". The signIn callback verifies the signature and
 * that the signed-in person on return is the same one.
 */
export async function startGoogleLinkAction() {
  const user = await requireUser();
  const secret = process.env.AUTH_SECRET;
  if (!googleEnabled || !secret) redirect("/account?google_error=google_failed");

  const existing = await prisma.account.findFirst({ where: { userId: user.id, provider: "google" } });
  if (existing) redirect("/account?google_error=google_person_has_other");

  const cookieStore = await cookies();
  cookieStore.set(LINK_COOKIE, signLinkState(user.id, secret), {
    httpOnly: true,
    sameSite: "lax", // must survive the top-level redirect back from Google
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: LINK_TTL_MS / 1000,
  });
  await signIn("google", { redirectTo: "/account" });
}

export async function unlinkGoogleAction() {
  const user = await requireUser();
  const result = await unlinkGoogle(prisma, user.id);
  if (!result.ok) {
    redirect(`/account?google_error=${result.code === "no_password" ? "unlink_no_password" : "google_failed"}`);
  }
  await recordAudit("PERSON", user.id, "UPDATE", user.id, { googleUnlinked: true });
  revalidatePath("/account");
  redirect("/account?google=unlinked");
}
