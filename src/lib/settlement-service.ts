import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { isGroupMember, getOrCreateDirectGroup } from "@/lib/group-access";
import { recordAudit } from "@/lib/audit";
import { encryptSettlementFields } from "@/lib/encrypted-fields";

/** Settlement create/update shared by the settle-up form and the Claude connector. Not a server-actions file on purpose. */
export type SettlementInput = {
  settlementId?: string;
  fromPersonId: string;
  toPersonId: string;
  amount: string;
  currency: string;
  method: "CASH" | "VENMO" | "ZELLE" | "PAYPAL" | "BANK_TRANSFER" | "OTHER";
  date: string;
  note?: string;
  groupId?: string;
};

export type SaveSettlementResult = { error: string } | { settlementId: string; groupId: string };

export async function saveSettlement(userId: string, input: SettlementInput): Promise<SaveSettlementResult> {
  const { settlementId, fromPersonId, toPersonId, amount, currency, method, date, note, groupId: submittedGroupId } = input;

  if (fromPersonId === toPersonId) return { error: "Pick two different people" };

  if (settlementId) {
    const existing = await prisma.settlement.findUnique({ where: { id: settlementId } });
    if (!existing || existing.deletedAt) return { error: "Payment not found" };
    if (!(await isGroupMember(existing.groupId, userId))) return { error: "You don't have access to this payment" };
  }

  let groupId: string;
  if (submittedGroupId) {
    if (!(await isGroupMember(submittedGroupId, userId))) return { error: "You're not a member of this group" };
    groupId = submittedGroupId;
  } else {
    if (userId !== fromPersonId && userId !== toPersonId) {
      return { error: "You can only record a direct payment between yourself and someone else" };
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

  let savedId = settlementId ?? "";
  if (settlementId) {
    await prisma.settlement.update({ where: { id: settlementId }, data });
    await recordAudit("SETTLEMENT", settlementId, "UPDATE", userId, { fromPersonId, toPersonId, amount }, groupId);
  } else {
    const settlement = await prisma.settlement.create({ data: { ...data, createdById: userId } });
    savedId = settlement.id;
    await recordAudit("SETTLEMENT", settlement.id, "CREATE", userId, { fromPersonId, toPersonId, amount }, groupId);
  }

  return { settlementId: savedId, groupId };
}

export function revalidateSettlementPaths(fromPersonId: string, toPersonId: string, groupId: string) {
  revalidatePath("/");
  revalidatePath("/people");
  revalidatePath("/groups");
  revalidatePath(`/people/${fromPersonId}`);
  revalidatePath(`/people/${toPersonId}`);
  revalidatePath(`/groups/${groupId}`);
}
