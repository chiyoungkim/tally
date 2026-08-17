"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import Decimal from "decimal.js";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/session";
import { recordAudit } from "@/lib/audit";
import { sumDecimals } from "@/lib/split";
import { getGroupSimplifiedDebts } from "@/lib/balances";

const decimalString = z.string().refine((v) => !new Decimal(v || "0").isNaN(), "Invalid amount");

const setDefaultSplitSchema = z.object({
  groupId: z.string().min(1),
  splitType: z.enum(["EQUAL", "PERCENTAGE", "SHARES"]),
  values: z.record(z.string(), decimalString).optional(),
});

export async function setGroupDefaultSplitAction(
  _prevState: string | undefined,
  formData: FormData,
): Promise<string | undefined> {
  const user = await requireUser();

  const raw = formData.get("payload");
  if (typeof raw !== "string") return "Missing form data";

  let payload: z.infer<typeof setDefaultSplitSchema>;
  try {
    payload = setDefaultSplitSchema.parse(JSON.parse(raw));
  } catch (e) {
    return e instanceof z.ZodError ? e.issues[0]?.message ?? "Invalid input" : "Invalid input";
  }

  const membership = await prisma.groupMember.findUnique({
    where: { groupId_personId: { groupId: payload.groupId, personId: user.id } },
  });
  if (!membership) return "You're not a member of this group";

  if (payload.splitType === "PERCENTAGE") {
    const total = sumDecimals(Object.values(payload.values ?? {}).map((v) => new Decimal(v)));
    if (!total.eq(100)) return "Percentages must add up to 100";
  }
  if (payload.splitType === "SHARES") {
    const total = sumDecimals(Object.values(payload.values ?? {}).map((v) => new Decimal(v)));
    if (total.lte(0)) return "Add at least one share";
  }

  await prisma.group.update({
    where: { id: payload.groupId },
    data: {
      defaultSplitType: payload.splitType === "EQUAL" ? null : payload.splitType,
      defaultSplitValues: payload.splitType === "EQUAL" ? Prisma.JsonNull : payload.values,
    },
  });

  await recordAudit("GROUP", payload.groupId, "UPDATE", user.id, {
    defaultSplitType: payload.splitType,
  });

  revalidatePath(`/groups/${payload.groupId}`);
  revalidatePath("/add");
}

export async function renameGroupAction(
  _prevState: string | undefined,
  formData: FormData,
): Promise<string | undefined> {
  const user = await requireUser();
  const groupId = formData.get("groupId") as string;
  const name = (formData.get("name") as string)?.trim();

  if (!name) return "Name is required";

  const membership = await prisma.groupMember.findUnique({
    where: { groupId_personId: { groupId, personId: user.id } },
  });
  if (!membership) return "You're not a member of this group";

  await prisma.group.update({ where: { id: groupId }, data: { name } });
  await recordAudit("GROUP", groupId, "UPDATE", user.id, { name });

  revalidatePath(`/groups/${groupId}`);
  revalidatePath("/groups");
}

export async function addGroupMemberAction(groupId: string, personId: string): Promise<{ error?: string }> {
  const user = await requireUser();

  const membership = await prisma.groupMember.findUnique({
    where: { groupId_personId: { groupId, personId: user.id } },
  });
  if (!membership) return { error: "You're not a member of this group" };

  const existing = await prisma.groupMember.findUnique({
    where: { groupId_personId: { groupId, personId } },
  });
  if (existing) return { error: "Already a member" };

  await prisma.groupMember.create({ data: { groupId, personId } });
  await recordAudit("GROUP", groupId, "UPDATE", user.id, { addedMember: personId });

  revalidatePath(`/groups/${groupId}`);
  return {};
}

/** Removes a member, but only if they're settled up within this group (net zero). */
async function removeMemberIfSettled(groupId: string, personId: string, actingUserId: string): Promise<{ error?: string }> {
  const debts = await getGroupSimplifiedDebts(groupId);
  const hasOpenBalance = debts.some((d) => d.debtorId === personId || d.creditorId === personId);
  if (hasOpenBalance) {
    return { error: "This person still has an open balance in this group. Settle up first." };
  }

  await prisma.groupMember.delete({ where: { groupId_personId: { groupId, personId } } });
  await recordAudit("GROUP", groupId, "UPDATE", actingUserId, { removedMember: personId });

  revalidatePath(`/groups/${groupId}`);
  revalidatePath("/groups");
  return {};
}

export async function removeGroupMemberAction(groupId: string, personId: string): Promise<{ error?: string }> {
  const user = await requireUser();

  const membership = await prisma.groupMember.findUnique({
    where: { groupId_personId: { groupId, personId: user.id } },
  });
  if (!membership) return { error: "You're not a member of this group" };

  return removeMemberIfSettled(groupId, personId, user.id);
}

export async function leaveGroupAction(groupId: string): Promise<{ error?: string }> {
  const user = await requireUser();
  return removeMemberIfSettled(groupId, user.id, user.id);
}
