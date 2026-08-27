"use server";

import Decimal from "decimal.js";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { isGroupMember } from "@/lib/group-access";
import { recordAudit } from "@/lib/audit";
import { encryptField, decryptField } from "@/lib/crypto";
import { decryptSplit } from "@/lib/encrypted-fields";
import { equalSplit, percentageSplit, sharesSplit } from "@/lib/split";
import { scanReceipt, type ScannedReceipt, type ReceiptImageMediaType } from "@/lib/receipt-scan";
import { revalidatePath } from "next/cache";
import type { ExpenseSplit } from "@prisma/client";

const ACCEPTED_RECEIPT_TYPES: ReceiptImageMediaType[] = ["image/jpeg", "image/png", "image/gif", "image/webp"];

type ExpenseWithSplits = {
  id: string;
  groupId: string;
  splitType: string;
  splits: ExpenseSplit[];
};

function revalidateExpensePaths(groupId: string, expenseId: string) {
  revalidatePath("/");
  revalidatePath("/people");
  revalidatePath("/groups");
  revalidatePath(`/groups/${groupId}`);
  revalidatePath(`/expenses/${expenseId}`);
}

/**
 * Shared by the original fire-and-forget finalize path and the user-initiated retry action.
 * Re-derives the split amounts from the expense's existing ratios (participant list /
 * percentage / share values), never from anything the caller passes in directly.
 */
async function applyReceiptScanResult(
  expense: ExpenseWithSplits,
  scan: ScannedReceipt | null,
  userId: string,
): Promise<{ ok: boolean }> {
  const total = scan ? new Decimal(scan.total || "0") : new Decimal(0);
  if (!scan || total.isNaN() || total.lte(0)) {
    await prisma.expense.update({
      where: { id: expense.id },
      data: { pendingReceiptScan: false, receiptScanFailed: true },
    });
    revalidateExpensePaths(expense.groupId, expense.id);
    return { ok: false };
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
      where: { id: expense.id },
      data: {
        amountEnc: encryptField(amountStr, expense.groupId),
        pendingReceiptScan: false,
        receiptScanFailed: false,
      },
    }),
    ...expense.splits.map((s) =>
      prisma.expenseSplit.update({
        where: { id: s.id },
        data: { amountEnc: encryptField((splits.get(s.personId) ?? new Decimal(0)).toString(), expense.groupId) },
      }),
    ),
    prisma.expensePayment.updateMany({
      where: { expenseId: expense.id },
      data: { amountEnc: encryptField(amountStr, expense.groupId) },
    }),
  ]);

  await recordAudit(
    "EXPENSE",
    expense.id,
    "UPDATE",
    userId,
    { amount: amountStr, receiptScanFinalized: true },
    expense.groupId,
  );

  revalidateExpensePaths(expense.groupId, expense.id);
  return { ok: true };
}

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

  await applyReceiptScanResult(expense, scan, user.id);
}

/**
 * User-initiated re-scan, triggered from the expense detail page. With `newImage`, replaces the
 * stored receipt photo and scans that instead of the original -- for when the first photo was the
 * actual problem, not just a flaky scan.
 */
export async function rescanReceiptAction(
  expenseId: string,
  newImage?: { url: string; base64: string; mediaType: string },
): Promise<{ ok: boolean; message: string }> {
  const user = await requireUser();

  const expense = await prisma.expense.findUnique({ where: { id: expenseId }, include: { splits: true } });
  if (!expense || expense.deletedAt) return { ok: false, message: "Expense not found" };
  if (!(await isGroupMember(expense.groupId, user.id))) return { ok: false, message: "Not authorized" };

  let base64: string;
  let mediaType: ReceiptImageMediaType;

  if (newImage) {
    if (!ACCEPTED_RECEIPT_TYPES.includes(newImage.mediaType as ReceiptImageMediaType)) {
      return { ok: false, message: "Please choose a JPEG, PNG, GIF, or WebP photo." };
    }
    await prisma.expense.update({
      where: { id: expenseId },
      data: { receiptUrlEnc: encryptField(newImage.url, expense.groupId) },
    });
    base64 = newImage.base64;
    mediaType = newImage.mediaType as ReceiptImageMediaType;
  } else {
    if (!expense.receiptUrlEnc) return { ok: false, message: "No receipt image on file for this expense" };
    const receiptUrl = decryptField(expense.receiptUrlEnc, expense.groupId);
    try {
      const res = await fetch(receiptUrl);
      if (!res.ok) throw new Error(`Fetch failed: ${res.status}`);
      const contentType = res.headers.get("content-type") ?? "image/jpeg";
      mediaType = ACCEPTED_RECEIPT_TYPES.includes(contentType as ReceiptImageMediaType)
        ? (contentType as ReceiptImageMediaType)
        : "image/jpeg";
      base64 = Buffer.from(await res.arrayBuffer()).toString("base64");
    } catch {
      return { ok: false, message: "Couldn't fetch the stored receipt image. Try uploading a new photo instead." };
    }
  }

  await prisma.expense.update({
    where: { id: expenseId },
    data: { pendingReceiptScan: true, receiptScanFailed: false },
  });
  revalidateExpensePaths(expense.groupId, expenseId);

  let scan: ScannedReceipt | null = null;
  try {
    scan = await scanReceipt(base64, mediaType);
  } catch {
    scan = null;
  }

  const refreshed = await prisma.expense.findUnique({ where: { id: expenseId }, include: { splits: true } });
  if (!refreshed) return { ok: false, message: "Expense not found" };

  const result = await applyReceiptScanResult(refreshed, scan, user.id);
  return result.ok
    ? { ok: true, message: "Receipt scanned successfully" }
    : { ok: false, message: "Couldn't read that receipt. You can enter the amount manually instead." };
}

/**
 * Plain "attach a photo for my records" path -- always safe regardless of split complexity,
 * since it never touches the amount or splits, just the stored receipt image.
 */
export async function attachReceiptAction(expenseId: string, receiptUrl: string): Promise<{ ok: boolean; message: string }> {
  const user = await requireUser();

  const expense = await prisma.expense.findUnique({ where: { id: expenseId } });
  if (!expense || expense.deletedAt) return { ok: false, message: "Expense not found" };
  if (!(await isGroupMember(expense.groupId, user.id))) return { ok: false, message: "Not authorized" };

  await prisma.expense.update({
    where: { id: expenseId },
    data: { receiptUrlEnc: encryptField(receiptUrl, expense.groupId) },
  });
  revalidateExpensePaths(expense.groupId, expenseId);

  return { ok: true, message: "Receipt attached" };
}
