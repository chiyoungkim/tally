"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import Decimal from "decimal.js";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { recordAudit } from "@/lib/audit";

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

  const { settlementId, fromPersonId, toPersonId, amount, currency, method, date, note, groupId, returnTo } =
    parsed.data;

  if (fromPersonId === toPersonId) return "Pick two different people";

  const data = {
    fromPersonId,
    toPersonId,
    amount,
    currency,
    method,
    date: new Date(date),
    note: note || null,
    groupId: groupId || null,
  };

  if (settlementId) {
    const existing = await prisma.settlement.findUnique({ where: { id: settlementId } });
    if (!existing || existing.deletedAt) return "Payment not found";
    await prisma.settlement.update({ where: { id: settlementId }, data });
    await recordAudit("SETTLEMENT", settlementId, "UPDATE", user.id, { fromPersonId, toPersonId, amount });
  } else {
    const settlement = await prisma.settlement.create({ data: { ...data, createdById: user.id } });
    await recordAudit("SETTLEMENT", settlement.id, "CREATE", user.id, { fromPersonId, toPersonId, amount });
  }

  revalidatePath("/");
  revalidatePath("/people");
  revalidatePath("/groups");
  revalidatePath(`/people/${fromPersonId}`);
  revalidatePath(`/people/${toPersonId}`);
  if (groupId) revalidatePath(`/groups/${groupId}`);

  redirect(returnTo);
}

export async function deleteSettlementAction(settlementId: string, returnTo: string): Promise<void> {
  const user = await requireUser();

  const settlement = await prisma.settlement.findUnique({ where: { id: settlementId } });
  if (!settlement || settlement.deletedAt) return;

  await prisma.settlement.update({ where: { id: settlementId }, data: { deletedAt: new Date() } });
  await recordAudit("SETTLEMENT", settlementId, "DELETE", user.id, {
    fromPersonId: settlement.fromPersonId,
    toPersonId: settlement.toPersonId,
  });

  revalidatePath("/");
  revalidatePath("/people");
  revalidatePath("/groups");
  revalidatePath(`/people/${settlement.fromPersonId}`);
  revalidatePath(`/people/${settlement.toPersonId}`);
  if (settlement.groupId) revalidatePath(`/groups/${settlement.groupId}`);

  redirect(returnTo);
}
