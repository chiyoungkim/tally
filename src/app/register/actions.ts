"use server";

import { z } from "zod";
import bcrypt from "bcryptjs";
import { AuthError } from "next-auth";
import { signIn } from "@/auth";
import { prisma } from "@/lib/prisma";
import { recordAudit } from "@/lib/audit";

const registerSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required").max(100),
    email: z.email("Enter a valid email"),
    password: z.string().min(6, "Password must be at least 6 characters"),
    confirmPassword: z.string(),
    inviteCode: z.string().trim().min(1, "Enter the invitation code"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords don't match",
    path: ["confirmPassword"],
  });

export async function registerAction(
  _prevState: string | undefined,
  formData: FormData,
): Promise<string | undefined> {
  const parsed = registerSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
    inviteCode: formData.get("inviteCode"),
  });
  if (!parsed.success) return parsed.error.issues[0]?.message ?? "Invalid input";

  const { name, email, password, inviteCode } = parsed.data;

  const settings = await prisma.settings.findUnique({ where: { id: 1 } });
  if (!settings?.inviteCode) return "Registration is currently closed.";
  if (inviteCode !== settings.inviteCode)
    return `DEBUG mismatch: got=${JSON.stringify(inviteCode)} expected=${JSON.stringify(settings.inviteCode)}`;

  const existing = await prisma.person.findUnique({ where: { email } });
  if (existing) return "That email is already in use.";

  const person = await prisma.person.create({
    data: {
      name,
      email,
      passwordHash: await bcrypt.hash(password, 12),
      role: "MEMBER",
      isGhost: false,
    },
  });

  await recordAudit("PERSON", person.id, "CREATE", person.id, { name, selfRegistered: true });

  try {
    await signIn("credentials", { email, password, redirectTo: "/" });
  } catch (error) {
    if (error instanceof AuthError) return "Account created, but sign-in failed. Try logging in.";
    throw error;
  }
}
