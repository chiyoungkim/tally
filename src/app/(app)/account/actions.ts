"use server";

import { z } from "zod";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { recordAudit } from "@/lib/audit";

const profileSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  email: z.email("Enter a valid email"),
  currentPassword: z.string().optional(),
});

export async function updateProfileAction(
  _prevState: string | undefined,
  formData: FormData,
): Promise<string | undefined> {
  const user = await requireUser();

  const parsed = profileSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    currentPassword: formData.get("currentPassword") || undefined,
  });
  if (!parsed.success) return parsed.error.issues[0]?.message ?? "Invalid input";

  const { name, email, currentPassword } = parsed.data;

  const person = await prisma.person.findUnique({ where: { id: user.id } });
  if (!person) return "Account not found";

  // Accounts that sign in with Google have no password; their session is the confirmation.
  if (person.passwordHash) {
    if (!currentPassword) return "Enter your current password to save changes";
    const valid = await bcrypt.compare(currentPassword, person.passwordHash);
    if (!valid) return "Current password is incorrect";
  }

  if (email !== person.email) {
    const existing = await prisma.person.findUnique({ where: { email } });
    if (existing) return "That email is already in use.";
  }

  await prisma.person.update({ where: { id: user.id }, data: { name, email } });
  await recordAudit("PERSON", user.id, "UPDATE", user.id, { name, email });

  revalidatePath("/account");
  return undefined;
}

const paymentHandlesSchema = z.object({
  venmoHandle: z.string().trim().max(50).optional(),
  paypalHandle: z.string().trim().max(50).optional(),
});

/** Not gated by current-password re-auth like updateProfileAction -- these are public payment
 * handles for the Settle Up deep link, not sensitive enough to warrant it. */
export async function updatePaymentHandlesAction(
  _prevState: string | undefined,
  formData: FormData,
): Promise<string | undefined> {
  const user = await requireUser();

  const parsed = paymentHandlesSchema.safeParse({
    venmoHandle: formData.get("venmoHandle") || undefined,
    paypalHandle: formData.get("paypalHandle") || undefined,
  });
  if (!parsed.success) return parsed.error.issues[0]?.message ?? "Invalid input";

  const venmoHandle = parsed.data.venmoHandle?.replace(/^@/, "") || null;
  const paypalHandle = parsed.data.paypalHandle || null;

  await prisma.person.update({ where: { id: user.id }, data: { venmoHandle, paypalHandle } });
  await recordAudit("PERSON", user.id, "UPDATE", user.id, { venmoHandle, paypalHandle });

  revalidatePath("/account");
  return undefined;
}

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: z.string().min(6, "Password must be at least 6 characters"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords don't match",
    path: ["confirmPassword"],
  });

export async function updatePasswordAction(
  _prevState: string | undefined,
  formData: FormData,
): Promise<string | undefined> {
  const user = await requireUser();

  const parsed = passwordSchema.safeParse({
    currentPassword: formData.get("currentPassword"),
    newPassword: formData.get("newPassword"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) return parsed.error.issues[0]?.message ?? "Invalid input";

  const { currentPassword, newPassword } = parsed.data;

  const person = await prisma.person.findUnique({ where: { id: user.id } });
  if (!person?.passwordHash) return "Account not found";

  const valid = await bcrypt.compare(currentPassword, person.passwordHash);
  if (!valid) return "Current password is incorrect";

  await prisma.person.update({
    where: { id: user.id },
    data: { passwordHash: await bcrypt.hash(newPassword, 12) },
  });
  await recordAudit("PERSON", user.id, "UPDATE", user.id, { passwordChanged: true });

  revalidatePath("/account");
  return undefined;
}
