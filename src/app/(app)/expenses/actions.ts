"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import Decimal from "decimal.js";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { recordAudit } from "@/lib/audit";
import { equalSplit, sharesSplit, percentageSplit, itemizedSplit, sumDecimals } from "@/lib/split";
import { CATEGORIES } from "@/lib/categories";
import type { Category, SplitType } from "@prisma/client";

const decimalString = z.string().refine((v) => !new Decimal(v || "0").isNaN(), "Invalid amount");

const payloadSchema = z.object({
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

type Payload = z.infer<typeof payloadSchema>;

function computeSplits(payload: Payload, amount: Decimal): Map<string, Decimal> | string {
  switch (payload.splitType as SplitType) {
    case "EQUAL":
      return equalSplit(amount, payload.participantIds);
    case "EXACT": {
      const entries = payload.participantIds.map(
        (id) => [id, new Decimal(payload.exactAmounts?.[id] ?? "0")] as const,
      );
      const total = sumDecimals(entries.map(([, v]) => v));
      if (!total.eq(amount)) return "Exact amounts must add up to the total";
      return new Map(entries);
    }
    case "PERCENTAGE": {
      const entries = payload.participantIds.map(
        (id) => [id, new Decimal(payload.percentages?.[id] ?? "0")] as const,
      );
      const total = sumDecimals(entries.map(([, v]) => v));
      if (!total.eq(100)) return "Percentages must add up to 100";
      return percentageSplit(amount, new Map(entries));
    }
    case "SHARES": {
      const entries = payload.participantIds.map((id) => [id, new Decimal(payload.shares?.[id] ?? "0")] as const);
      const total = sumDecimals(entries.map(([, v]) => v));
      if (total.lte(0)) return "Add at least one share";
      return sharesSplit(amount, new Map(entries));
    }
    case "ITEMIZED": {
      if (!payload.items || payload.items.length === 0) return "Add at least one item";
      const items = payload.items.map((i) => ({
        amount: new Decimal(i.amount),
        assignedPersonIds: i.assignedPersonIds,
      }));
      const itemsTotal = sumDecimals(items.map((i) => i.amount));
      const tax = new Decimal(payload.taxAmount || "0");
      const tip = new Decimal(payload.tipAmount || "0");
      if (!itemsTotal.plus(tax).plus(tip).eq(amount)) {
        return "Items + tax + tip must add up to the total";
      }
      return itemizedSplit(items, tax, tip);
    }
    default:
      return "Invalid split type";
  }
}

function splitsToCreateInput(payload: Payload, splits: Map<string, Decimal>) {
  return Array.from(splits.entries()).map(([personId, amt]) => ({
    personId,
    amount: amt.toString(),
    shareValue:
      payload.splitType === "PERCENTAGE"
        ? (payload.percentages?.[personId] ?? null)
        : payload.splitType === "SHARES"
          ? (payload.shares?.[personId] ?? null)
          : null,
  }));
}

export async function saveExpenseAction(
  _prevState: string | undefined,
  formData: FormData,
): Promise<string | undefined> {
  const user = await requireUser();

  const raw = formData.get("payload");
  if (typeof raw !== "string") return "Missing form data";

  let payload: Payload;
  try {
    payload = payloadSchema.parse(JSON.parse(raw));
  } catch (e) {
    return e instanceof z.ZodError ? e.issues[0]?.message ?? "Invalid input" : "Invalid input";
  }

  const amount = new Decimal(payload.amount);
  if (amount.lte(0)) return "Amount must be greater than zero";

  const payersTotal = sumDecimals(payload.payers.map((p) => new Decimal(p.amount)));
  if (!payersTotal.eq(amount)) return "Payer amounts must add up to the total";

  const splits = computeSplits(payload, amount);
  if (typeof splits === "string") return splits;

  const baseData = {
    description: payload.description,
    amount: amount.toString(),
    currency: payload.currency,
    date: new Date(payload.date),
    category: payload.category as Category,
    splitType: payload.splitType as SplitType,
    groupId: payload.groupId,
    notes: payload.notes || null,
    receiptUrl: payload.receiptUrl || null,
    taxAmount: payload.taxAmount ? payload.taxAmount : null,
    tipAmount: payload.tipAmount ? payload.tipAmount : null,
    occasion: payload.occasion || null,
  };

  const isEdit = Boolean(payload.expenseId);
  let expenseId: string;

  if (isEdit) {
    expenseId = payload.expenseId!;
    const existing = await prisma.expense.findUnique({ where: { id: expenseId } });
    if (!existing || existing.deletedAt) return "Expense not found";

    await prisma.$transaction([
      prisma.expensePayment.deleteMany({ where: { expenseId } }),
      prisma.expenseSplit.deleteMany({ where: { expenseId } }),
      prisma.expenseItem.deleteMany({ where: { expenseId } }),
      prisma.expense.update({
        where: { id: expenseId },
        data: {
          ...baseData,
          payments: { create: payload.payers.map((p) => ({ personId: p.personId, amount: p.amount })) },
          splits: { create: splitsToCreateInput(payload, splits) },
          items:
            payload.splitType === "ITEMIZED" && payload.items
              ? {
                  create: payload.items.map((item) => ({
                    description: item.description,
                    amount: item.amount,
                    assignments: { create: item.assignedPersonIds.map((personId) => ({ personId })) },
                  })),
                }
              : undefined,
        },
      }),
    ]);

    await recordAudit("EXPENSE", expenseId, "UPDATE", user.id, {
      description: payload.description,
      amount: amount.toString(),
      splitType: payload.splitType,
    });
  } else {
    const expense = await prisma.expense.create({
      data: {
        ...baseData,
        createdById: user.id,
        payments: { create: payload.payers.map((p) => ({ personId: p.personId, amount: p.amount })) },
        splits: { create: splitsToCreateInput(payload, splits) },
        items:
          payload.splitType === "ITEMIZED" && payload.items
            ? {
                create: payload.items.map((item) => ({
                  description: item.description,
                  amount: item.amount,
                  assignments: { create: item.assignedPersonIds.map((personId) => ({ personId })) },
                })),
              }
            : undefined,
      },
    });
    expenseId = expense.id;

    await recordAudit("EXPENSE", expenseId, "CREATE", user.id, {
      description: payload.description,
      amount: amount.toString(),
      splitType: payload.splitType,
    });
  }

  revalidatePath("/");
  revalidatePath("/people");
  revalidatePath("/groups");
  revalidatePath("/occasions");
  revalidatePath(`/expenses/${expenseId}`);
  if (payload.groupId) revalidatePath(`/groups/${payload.groupId}`);
  for (const id of payload.participantIds) revalidatePath(`/people/${id}`);

  redirect(payload.groupId ? `/groups/${payload.groupId}` : `/expenses/${expenseId}`);
}

/** Tags a batch of already-existing expenses with an occasion, e.g. bundling several receipts under "Cabin Trip 2026". */
export async function bulkSetOccasionAction(expenseIds: string[], occasion: string): Promise<{ error?: string }> {
  const user = await requireUser();
  const trimmed = occasion.trim();
  if (!trimmed) return { error: "Enter an occasion name" };
  if (expenseIds.length === 0) return { error: "Pick at least one expense" };

  await Promise.all(
    expenseIds.map(async (id) => {
      await prisma.expense.update({ where: { id }, data: { occasion: trimmed } });
      await recordAudit("EXPENSE", id, "UPDATE", user.id, { occasion: trimmed });
    }),
  );

  revalidatePath("/occasions");
  revalidatePath(`/occasions/${encodeURIComponent(trimmed)}`);
  return {};
}

export async function removeFromOccasionAction(expenseId: string): Promise<void> {
  const user = await requireUser();
  const expense = await prisma.expense.findUnique({ where: { id: expenseId } });
  if (!expense) return;

  await prisma.expense.update({ where: { id: expenseId }, data: { occasion: null } });
  await recordAudit("EXPENSE", expenseId, "UPDATE", user.id, { occasion: null });

  revalidatePath("/occasions");
  if (expense.occasion) revalidatePath(`/occasions/${encodeURIComponent(expense.occasion)}`);
}

export async function deleteExpenseAction(expenseId: string, returnTo?: string): Promise<void> {
  const user = await requireUser();

  const expense = await prisma.expense.findUnique({
    where: { id: expenseId },
    include: { splits: true },
  });
  if (!expense || expense.deletedAt) return;

  await prisma.expense.update({ where: { id: expenseId }, data: { deletedAt: new Date() } });
  await recordAudit("EXPENSE", expenseId, "DELETE", user.id, { description: expense.description });

  revalidatePath("/");
  revalidatePath("/people");
  revalidatePath("/groups");
  if (expense.groupId) revalidatePath(`/groups/${expense.groupId}`);
  for (const split of expense.splits) revalidatePath(`/people/${split.personId}`);

  redirect(returnTo ?? (expense.groupId ? `/groups/${expense.groupId}` : "/"));
}
