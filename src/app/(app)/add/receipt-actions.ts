"use server";

import Decimal from "decimal.js";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { isGroupMember } from "@/lib/group-access";
import { recordAudit } from "@/lib/audit";
import { encryptField } from "@/lib/crypto";
import { decryptSplit } from "@/lib/encrypted-fields";
import { equalSplit, percentageSplit, sharesSplit } from "@/lib/split";
import type { ScannedReceipt } from "@/lib/receipt-scan";
import { revalidatePath } from "next/cache";

/**
 * Fired by the client right after a receipt-first quick-add submit, once the AI scan resolves
 * (or fails). Re-derives everything from the DB rather than trusting the caller, and no-ops
 * unless the expense is still actually pending -- a manual edit or delete in the meantime wins.
 */
export async function finalizeReceiptScanAction(expenseId: string, scan: ScannedReceipt | null): Promise<void> {
  const user = await requireUser();

  const expense = await prisma.expense.findUnique({ where: { id: expenseId }, include: { splits: true } });
  if (!expense || expense.deletedAt || !expense.pendingReceiptScan) return;
  if (!(await isGroupMember(expense.groupId, user.id))) return;

  const total = scan ? new Decimal(scan.total || "0") : new Decimal(0);
  if (!scan || total.isNaN() || total.lte(0)) {
    await prisma.expense.update({ where: { id: expenseId }, data: { pendingReceiptScan: false } });
    return;
  }

  const decryptedSplits = expense.splits.map((s) => decryptSplit(s, expense.groupId));
  const participantIds = decryptedSplits.map((s) => s.personId);

  let splits: Map<string, Decimal>;
  if (expense.splitType === "PERCENTAGE" || expense.splitType === "SHARES") {
    const entries = new Map(decryptedSplits.map((s) => [s.personId, new Decimal(s.shareValue ?? "0")]));
    splits = expense.splitType === "PERCENTAGE" ? percentageSplit(total, entries) : sharesSplit(total, entries);
  } else {
    splits = equalSplit(total, participantIds);
  }

  const amountStr = total.toString();
  await prisma.$transaction([
    prisma.expense.update({
      where: { id: expenseId },
      data: { amountEnc: encryptField(amountStr, expense.groupId), pendingReceiptScan: false },
    }),
    ...expense.splits.map((s) =>
      prisma.expenseSplit.update({
        where: { id: s.id },
        data: { amountEnc: encryptField((splits.get(s.personId) ?? new Decimal(0)).toString(), expense.groupId) },
      }),
    ),
    prisma.expensePayment.updateMany({
      where: { expenseId },
      data: { amountEnc: encryptField(amountStr, expense.groupId) },
    }),
  ]);

  await recordAudit("EXPENSE", expenseId, "UPDATE", user.id, { amount: amountStr, receiptScanFinalized: true }, expense.groupId);

  revalidatePath("/");
  revalidatePath("/people");
  revalidatePath("/groups");
  revalidatePath(`/groups/${expense.groupId}`);
  revalidatePath(`/expenses/${expenseId}`);
}
