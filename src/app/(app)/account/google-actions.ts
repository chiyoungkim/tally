"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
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
  await signIn("google", { redirectTo: "/account?google=linked" });
}

/** Unlinking requires choosing a new password in the same step, so nobody is left without a way in. */
export async function unlinkGoogleAction(
  _prevState: string | undefined,
  formData: FormData,
): Promise<string | undefined> {
  const user = await requireUser();
  const newPassword = formData.get("newPassword");
  const confirmPassword = formData.get("confirmPassword");
  if (typeof newPassword !== "string" || newPassword.length < 6) {
    return "Choose a new password of at least 6 characters.";
  }
  if (newPassword !== confirmPassword) return "Passwords don't match";

  const result = await unlinkGoogle(prisma, user.id, await bcrypt.hash(newPassword, 12));
  if (!result.ok) return "No Google account is linked.";

  await recordAudit("PERSON", user.id, "UPDATE", user.id, { googleUnlinked: true, passwordSet: true });
  revalidatePath("/account");
  redirect("/account?google=unlinked");
}
