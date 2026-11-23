import { z } from "zod";
import Decimal from "decimal.js";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { isGroupMember, getOrCreateDirectGroup } from "@/lib/group-access";
import { recordAudit } from "@/lib/audit";
import { encryptExpenseFields, encryptPaymentFields, encryptSplitFields, encryptItemFields } from "@/lib/encrypted-fields";
import { computeValidatedSplits, sumDecimals } from "@/lib/split";
import { CATEGORIES } from "@/lib/categories";
import type { Category, SplitType } from "@prisma/client";

/**
 * The expense create/update logic behind the "Add expense" form, shared with the Claude connector
 * (src/lib/mcp) so validation, encryption, balances and audit behave identically on both paths.
 * Not a server-actions file on purpose: these helpers must never become callable endpoints.
 */

export const decimalString = z.string().refine((v) => !new Decimal(v || "0").isNaN(), "Invalid amount");

export const expensePayloadSchema = z.object({
  expenseId: z.string().optional(),
  description: z.string().trim().min(1, "Add a description").max(200),
  amount: decimalString,
  currency: z.string().length(3),
  date: z.string().min(1),
  category: z.enum(CATEGORIES as [string, ...string[]]),
  groupId: z.string().nullable(),
  participantIds: z.array(z.string()).min(1, "Pick at least one person to split with"),
  payers: z.array(z.object({ personId: z.string(), amount: decimalString })).min(1, "Add at least one payer"),
  splitType: z.enum(["EQUAL", "EXACT", "PERCENTAGE", "SHARES", "ITEMIZED"]),
  exactAmounts: z.record(z.string(), decimalString).optional(),
  percentages: z.record(z.string(), decimalString).optional(),
  shares: z.record(z.string(), decimalString).optional(),
  items: z
    .array(
      z.object({
        description: z.string().trim().min(1),
        amount: decimalString,
        assignedPersonIds: z.array(z.string()).min(1),
      }),
    )
    .optional(),
  taxAmount: decimalString.optional(),
  tipAmount: decimalString.optional(),
  receiptUrl: z.string().optional(),
  notes: z.string().max(2000).optional(),
  occasion: z.string().trim().max(100).optional(),
});

export type ExpensePayload = z.infer<typeof expensePayloadSchema>;

function computeSplits(payload: ExpensePayload, amount: Decimal): Map<string, Decimal> | string {
  switch (payload.splitType as SplitType) {
    case "EQUAL":
      return computeValidatedSplits({ splitType: "EQUAL", participantIds: payload.participantIds }, amount);
    case "EXACT":
      return computeValidatedSplits(
        { splitType: "EXACT", participantIds: payload.participantIds, exactAmounts: payload.exactAmounts ?? {} },
        amount,
      );
    case "PERCENTAGE":
      return computeValidatedSplits(
        { splitType: "PERCENTAGE", participantIds: payload.participantIds, percentages: payload.percentages ?? {} },
        amount,
      );
    case "SHARES":
      return computeValidatedSplits(
        { splitType: "SHARES", participantIds: payload.participantIds, shares: payload.shares ?? {} },
        amount,
      );
    case "ITEMIZED":
      return computeValidatedSplits(
        { splitType: "ITEMIZED", items: payload.items ?? [], taxAmount: payload.taxAmount, tipAmount: payload.tipAmount },
        amount,
      );
    default:
      return "Invalid split type";
  }
}

function splitsToCreateInput(payload: ExpensePayload, splits: Map<string, Decimal>, groupId: string) {
  return Array.from(splits.entries()).map(([personId, amt]) => {
    const shareValue =
      payload.splitType === "PERCENTAGE"
        ? (payload.percentages?.[personId] ?? null)
        : payload.splitType === "SHARES"
          ? (payload.shares?.[personId] ?? null)
          : null;
    return {
      personId,
      ...encryptSplitFields(groupId, amt.toString(), shareValue),
    };
  });
}

export type SaveExpenseResult = { error: string } | { expenseId: string; groupId: string };

/**
 * Validates and persists an expense (create, or edit when payload.expenseId is set) on behalf of
 * `userId`, who must belong to the target group. Returns a user-facing error message instead of throwing.
 * `gameSource` (already validated) is stored on create only.
 */
export async function saveExpense(
  userId: string,
  payload: ExpensePayload,
  opts: { gameSource?: string | null } = {},
): Promise<SaveExpenseResult> {
  const amount = new Decimal(payload.amount);
  if (amount.lte(0)) return { error: "Amount must be greater than zero" };

  const payersTotal = sumDecimals(payload.payers.map((p) => new Decimal(p.amount)));
  if (!payersTotal.eq(amount)) return { error: "Payer amounts must add up to the total" };

  const splits = computeSplits(payload, amount);
  if (typeof splits === "string") return { error: splits };

  const isEdit = Boolean(payload.expenseId);

  if (isEdit) {
    const existing = await prisma.expense.findUnique({ where: { id: payload.expenseId! } });
    if (!existing || existing.deletedAt) return { error: "Expense not found" };
    if (!(await isGroupMember(existing.groupId, userId))) return { error: "You don't have access to this expense" };
  }

  let groupId: string;
  if (payload.groupId) {
    if (!(await isGroupMember(payload.groupId, userId))) return { error: "You're not a member of this group" };
    groupId = payload.groupId;
  } else {
    const peopleInvolved = new Set([...payload.payers.map((p) => p.personId), ...payload.participantIds]);
    if (peopleInvolved.size !== 2) {
      return { error: "Direct expenses are between exactly two people — create a group for more" };
    }
    const [personAId, personBId] = Array.from(peopleInvolved);
    groupId = await getOrCreateDirectGroup(personAId, personBId);
  }

  const taxAmount = payload.taxAmount ? payload.taxAmount : null;
  const tipAmount = payload.tipAmount ? payload.tipAmount : null;
  const receiptUrl = payload.receiptUrl || null;
  const notes = payload.notes || null;
  const occasion = payload.occasion || null;

  const baseData = {
    currency: payload.currency,
    date: new Date(payload.date),
    category: payload.category as Category,
    splitType: payload.splitType as SplitType,
    groupId,
    // A manual edit takes over from any in-flight receipt scan -- if this expense was pending
    // or had a failed scan, stop the eventual scan result from overwriting what the user just
    // set, and clear the stale "Scan failed" badge.
    pendingReceiptScan: false,
    receiptScanFailed: false,
    ...encryptExpenseFields(groupId, {
      description: payload.description,
      amount: amount.toString(),
      taxAmount,
      tipAmount,
      receiptUrl,
      notes,
      occasion,
    }),
  };

  const paymentsCreate = payload.payers.map((p) => ({
    personId: p.personId,
    ...encryptPaymentFields(groupId, p.amount),
  }));
  const itemsCreate =
    payload.splitType === "ITEMIZED" && payload.items
      ? {
          create: payload.items.map((item) => ({
            ...encryptItemFields(groupId, item.description, item.amount),
            assignments: { create: item.assignedPersonIds.map((personId) => ({ personId })) },
          })),
        }
      : undefined;

  let expenseId: string;
  if (isEdit) {
    expenseId = payload.expenseId!;
    await prisma.$transaction([
      prisma.expensePayment.deleteMany({ where: { expenseId } }),
      prisma.expenseSplit.deleteMany({ where: { expenseId } }),
      prisma.expenseItem.deleteMany({ where: { expenseId } }),
      prisma.expense.update({
        where: { id: expenseId },
        data: {
          ...baseData,
          payments: { create: paymentsCreate },
          splits: { create: splitsToCreateInput(payload, splits, groupId) },
          items: itemsCreate,
        },
      }),
    ]);

    await recordAudit(
      "EXPENSE",
      expenseId,
      "UPDATE",
      userId,
      { description: payload.description, amount: amount.toString(), splitType: payload.splitType },
      groupId,
    );
  } else {
    const expense = await prisma.expense.create({
      data: {
        ...baseData,
        gameSource: opts.gameSource ?? null,
        createdById: userId,
        payments: { create: paymentsCreate },
        splits: { create: splitsToCreateInput(payload, splits, groupId) },
        items: itemsCreate,
      },
    });
    expenseId = expense.id;

    await recordAudit(
      "EXPENSE",
      expenseId,
      "CREATE",
      userId,
      { description: payload.description, amount: amount.toString(), splitType: payload.splitType },
      groupId,
    );
  }

  return { expenseId, groupId };
}

export function revalidateExpensePaths(expenseId: string, groupId: string, participantIds: string[]) {
  revalidatePath("/");
  revalidatePath("/people");
  revalidatePath("/groups");
  revalidatePath("/occasions");
  revalidatePath(`/expenses/${expenseId}`);
  revalidatePath(`/groups/${groupId}`);
  for (const id of participantIds) revalidatePath(`/people/${id}`);
}
