"use server";

import { z } from "zod";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { recordAudit } from "@/lib/audit";
import { linkPersonToGp } from "@/lib/game-palace/provision";
import { gpConfigured } from "@/lib/game-palace/config";
import { listGpPeople } from "@/lib/game-palace/client";
import type { GpPerson } from "@/lib/game-palace/types";

const createPersonSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required").max(100),
    isGhost: z.boolean(),
    email: z.email().optional().or(z.literal("")),
    password: z.string().min(6, "Password must be at least 6 characters").optional().or(z.literal("")),
  })
  .refine((data) => data.isGhost || data.email, {
    message: "Email is required for people who will log in",
    path: ["email"],
  })
  .refine((data) => data.isGhost || data.password, {
    message: "Password is required for people who will log in",
    path: ["password"],
  });

export async function createPersonAction(
  _prevState: string | undefined,
  formData: FormData,
): Promise<string | undefined> {
  const admin = await requireAdmin();

  const isGhost = formData.get("isGhost") === "on";
  const parsed = createPersonSchema.safeParse({
    name: formData.get("name"),
    isGhost,
    email: formData.get("email") ?? "",
    password: formData.get("password") ?? "",
  });

  if (!parsed.success) {
    return parsed.error.issues[0]?.message ?? "Invalid input";
  }

  const { name, email, password } = parsed.data;

  if (email) {
    const existing = await prisma.person.findUnique({ where: { email } });
    if (existing) return "That email is already in use.";
  }

  const person = await prisma.person.create({
    data: {
      name,
      isGhost,
      email: isGhost ? null : email || null,
      passwordHash: isGhost ? null : password ? await bcrypt.hash(password, 12) : null,
      createdById: admin.id,
    },
  });

  await recordAudit("PERSON", person.id, "CREATE", admin.id, { name, isGhost });
  revalidatePath("/people");
}

const updatePersonSchema = z.object({
  personId: z.string().min(1),
  name: z.string().trim().min(1, "Name is required").max(100),
  isGhost: z.boolean(),
  role: z.enum(["ADMIN", "MEMBER"]),
  email: z.email().optional().or(z.literal("")),
  password: z.string().min(6, "Password must be at least 6 characters").optional().or(z.literal("")),
  venmoHandle: z.string().trim().max(50).optional(),
  paypalHandle: z.string().trim().max(50).optional(),
});

export async function updatePersonAction(
  _prevState: string | undefined,
  formData: FormData,
): Promise<string | undefined> {
  const admin = await requireAdmin();

  const isGhost = formData.get("isGhost") === "on";
  const parsed = updatePersonSchema.safeParse({
    personId: formData.get("personId"),
    name: formData.get("name"),
    isGhost,
    role: formData.get("role"),
    email: formData.get("email") ?? "",
    password: formData.get("password") ?? "",
    venmoHandle: formData.get("venmoHandle") || undefined,
    paypalHandle: formData.get("paypalHandle") || undefined,
  });

  if (!parsed.success) {
    return parsed.error.issues[0]?.message ?? "Invalid input";
  }

  const { personId, name, email, password, role, venmoHandle, paypalHandle } = parsed.data;

  const existing = await prisma.person.findUnique({ where: { id: personId } });
  if (!existing) return "Person not found";

  if (!isGhost && !email) return "Email is required for people who will log in";
  // People who sign in with Google have no password. Admins can't set one: that would quietly
  // re-enable password login for an account that was moved to Google (they can unlink from Account).
  const googleLinked =
    (await prisma.account.count({ where: { userId: personId, provider: "google" } })) > 0;
  if (googleLinked && password) {
    return "This person signs in with Google, so a password can't be set for them. They can unlink Google from their Account page.";
  }
  if (!isGhost && !existing.passwordHash && !googleLinked && !password) {
    return "Password is required for people who will log in";
  }
  if (isGhost && role === "ADMIN") return "A ghost can't be an admin -- they can't log in";

  if (!isGhost && email && email !== existing.email) {
    const emailTaken = await prisma.person.findUnique({ where: { email } });
    if (emailTaken && emailTaken.id !== personId) return "That email is already in use.";
  }

  if (existing.role === "ADMIN" && role === "MEMBER") {
    const otherAdmins = await prisma.person.count({ where: { role: "ADMIN", id: { not: personId } } });
    if (otherAdmins === 0) return "There has to be at least one admin.";
  }

  await prisma.person.update({
    where: { id: personId },
    data: {
      name,
      isGhost,
      role,
      email: isGhost ? null : email || null,
      passwordHash: isGhost ? null : password ? await bcrypt.hash(password, 12) : existing.passwordHash,
      venmoHandle: venmoHandle?.replace(/^@/, "") || null,
      paypalHandle: paypalHandle || null,
    },
  });

  await recordAudit("PERSON", personId, "UPDATE", admin.id, { name, isGhost, role });
  revalidatePath("/people");
  revalidatePath(`/people/${personId}`);
}

export async function setPersonArchivedAction(personId: string, archived: boolean): Promise<void> {
  const admin = await requireAdmin();

  await prisma.person.update({
    where: { id: personId },
    data: { archivedAt: archived ? new Date() : null },
  });

  await recordAudit("PERSON", personId, "UPDATE", admin.id, { archived });
  revalidatePath("/people");
  revalidatePath(`/people/${personId}`);
}

/**
 * Hard-deletes a person, but only if they have zero associated records --
 * any financial or activity history blocks deletion, since removing it
 * would corrupt other people's balance history. Archive instead in that case.
 */
export async function deletePersonAction(personId: string): Promise<{ error?: string }> {
  const admin = await requireAdmin();
  if (personId === admin.id) return { error: "You can't delete yourself." };

  const [groupCount, paymentCount, splitCount, itemAssignCount, settlementCount, expenseCount, recurringCount, auditCount] =
    await Promise.all([
      prisma.groupMember.count({ where: { personId } }),
      prisma.expensePayment.count({ where: { personId } }),
      prisma.expenseSplit.count({ where: { personId } }),
      prisma.expenseItemAssignment.count({ where: { personId } }),
      prisma.settlement.count({ where: { OR: [{ fromPersonId: personId }, { toPersonId: personId }] } }),
      prisma.expense.count({ where: { createdById: personId } }),
      prisma.recurringExpense.count({ where: { payerId: personId } }),
      prisma.auditLog.count({ where: { changedById: personId } }),
    ]);

  const hasHistory =
    groupCount + paymentCount + splitCount + itemAssignCount + settlementCount + expenseCount + recurringCount + auditCount >
    0;

  if (hasHistory) {
    return { error: "This person has activity history and can't be deleted. Archive them instead." };
  }

  await prisma.person.delete({ where: { id: personId } });
  await recordAudit("PERSON", personId, "DELETE", admin.id, {});
  revalidatePath("/people");
  return {};
}

/** Admin: Game Palace people, for linking a Tally person (incl. ghosts) by hand. */
export async function loadGpPeopleAction(
  q?: string,
): Promise<{ ok: true; people: GpPerson[] } | { ok: false; message: string }> {
  await requireAdmin();
  if (!gpConfigured()) return { ok: false, message: "The Game Palace link isn't configured." };
  const r = await listGpPeople(q?.trim() || undefined);
  return r.ok ? { ok: true, people: r.data } : r;
}

export async function linkGpPersonAction(personId: string, gpUserId: string): Promise<{ error?: string }> {
  const admin = await requireAdmin();
  if (!gpConfigured()) return { error: "The Game Palace link isn't configured." };
  if (!gpUserId) return { error: "Pick a Game Palace person." };

  const r = await linkPersonToGp(prisma, personId, gpUserId);
  if (!r.ok) return { error: r.error };
  await recordAudit("PERSON", personId, "UPDATE", admin.id, { gamePalaceLinked: true, gpUserId });
  revalidatePath("/people");
  revalidatePath(`/people/${personId}`);
  return {};
}

export async function unlinkGpPersonAction(personId: string): Promise<{ error?: string }> {
  const admin = await requireAdmin();
  const target = await prisma.person.findUnique({ where: { id: personId } });
  if (!target?.gamePalaceUserId) return { error: "Not linked." };
  await prisma.person.update({ where: { id: personId }, data: { gamePalaceUserId: null } });
  await recordAudit("PERSON", personId, "UPDATE", admin.id, {
    gamePalaceLinked: false,
    previousGpUserId: target.gamePalaceUserId,
  });
  revalidatePath("/people");
  revalidatePath(`/people/${personId}`);
  return {};
}
