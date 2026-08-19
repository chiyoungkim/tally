"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import Decimal from "decimal.js";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { isGroupMember, getOrCreateDirectGroup } from "@/lib/group-access";
import { recordAudit } from "@/lib/audit";
import { encryptSettlementFields } from "@/lib/encrypted-fields";

const settleSchema = z.object({
  settlementId: z.string().optional(),
  fromPersonId: z.string().min(1),
  toPersonId: z.string().min(1),
  amount: z.string().refine((v) => new Decimal(v || "0").gt(0), "Enter an amount greater than zero"),
  currency: z.string().length(3),
  method: z.enum(["CASH", "VENMO", "ZELLE", "PAYPAL", "BANK_TRANSFER", "OTHER"]),
  date: z.string().min(1),
  note: z.string().max(500).optional(),
  groupId: z.string().optional(),
  returnTo: z.string(),
});

export async function settleAction(
  _prevState: string | undefined,
  formData: FormData,
): Promise<string | undefined> {
  const user = await requireUser();

  const parsed = settleSchema.safeParse({
    settlementId: formData.get("settlementId") || undefined,
    fromPersonId: formData.get("fromPersonId"),
    toPersonId: formData.get("toPersonId"),
    amount: formData.get("amount"),
    currency: formData.get("currency"),
    method: formData.get("method"),
    date: formData.get("date"),
    note: formData.get("note") || undefined,
    groupId: formData.get("groupId") || undefined,
    returnTo: formData.get("returnTo"),
  });

  if (!parsed.success) {
    return parsed.error.issues[0]?.message ?? "Invalid input";
  }

  const {
    settlementId,
    fromPersonId,
    toPersonId,
    amount,
    currency,
    method,
    date,
    note,
    groupId: submittedGroupId,
    returnTo,
  } = parsed.data;

  if (fromPersonId === toPersonId) return "Pick two different people";

  if (settlementId) {
    const existing = await prisma.settlement.findUnique({ where: { id: settlementId } });
    if (!existing || existing.deletedAt) return "Payment not found";
    if (!(await isGroupMember(existing.groupId, user.id))) return "You don't have access to this payment";
  }

  let groupId: string;
  if (submittedGroupId) {
    if (!(await isGroupMember(submittedGroupId, user.id))) return "You're not a member of this group";
    groupId = submittedGroupId;
  } else {
    if (user.id !== fromPersonId && user.id !== toPersonId) {
      return "You can only record a direct payment between yourself and someone else";
    }
    groupId = await getOrCreateDirectGroup(fromPersonId, toPersonId);
  }

  const noteValue = note || null;
  const data = {
    fromPersonId,
    toPersonId,
    currency,
    method,
    date: new Date(date),
    groupId,
    ...encryptSettlementFields(groupId, amount, noteValue),
  };

  if (settlementId) {
    await prisma.settlement.update({ where: { id: settlementId }, data });
    await recordAudit("SETTLEMENT", settlementId, "UPDATE", user.id, { fromPersonId, toPersonId, amount }, groupId);
  } else {
    const settlement = await prisma.settlement.create({ data: { ...data, createdById: user.id } });
    await recordAudit("SETTLEMENT", settlement.id, "CREATE", user.id, { fromPersonId, toPersonId, amount }, groupId);
  }

  revalidatePath("/");
  revalidatePath("/people");
  revalidatePath("/groups");
  revalidatePath(`/people/${fromPersonId}`);
  revalidatePath(`/people/${toPersonId}`);
  revalidatePath(`/groups/${groupId}`);

  redirect(returnTo);
}

export async function deleteSettlementAction(settlementId: string, returnTo: string): Promise<void> {
  const user = await requireUser();

  const settlement = await prisma.settlement.findUnique({ where: { id: settlementId } });
  if (!settlement || settlement.deletedAt) return;
  if (!(await isGroupMember(settlement.groupId, user.id))) return;

  await prisma.settlement.update({ where: { id: settlementId }, data: { deletedAt: new Date() } });
  await recordAudit(
    "SETTLEMENT",
    settlementId,
    "DELETE",
    user.id,
    { fromPersonId: settlement.fromPersonId, toPersonId: settlement.toPersonId },
    settlement.groupId,
  );

  revalidatePath("/");
  revalidatePath("/people");
  revalidatePath("/groups");
  revalidatePath(`/people/${settlement.fromPersonId}`);
  revalidatePath(`/people/${settlement.toPersonId}`);
  revalidatePath(`/groups/${settlement.groupId}`);

  redirect(returnTo);
}
