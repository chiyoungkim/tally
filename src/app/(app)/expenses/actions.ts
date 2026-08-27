"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import Decimal from "decimal.js";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { isGroupMember, getOrCreateDirectGroup } from "@/lib/group-access";
import { recordAudit } from "@/lib/audit";
import { encryptExpenseFields, encryptPaymentFields, encryptSplitFields, encryptItemFields } from "@/lib/encrypted-fields";
import { encryptField, decryptField } from "@/lib/crypto";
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

function splitsToCreateInput(payload: Payload, splits: Map<string, Decimal>, groupId: string) {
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

  const isEdit = Boolean(payload.expenseId);

  if (isEdit) {
    const existing = await prisma.expense.findUnique({ where: { id: payload.expenseId! } });
    if (!existing || existing.deletedAt) return "Expense not found";
    if (!(await isGroupMember(existing.groupId, user.id))) return "You don't have access to this expense";
  }

  let groupId: string;
  if (payload.groupId) {
    if (!(await isGroupMember(payload.groupId, user.id))) return "You're not a member of this group";
    groupId = payload.groupId;
  } else {
    const peopleInvolved = new Set([...payload.payers.map((p) => p.personId), ...payload.participantIds]);
    if (peopleInvolved.size !== 2) {
      return "Direct expenses are between exactly two people — create a group for more";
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
      user.id,
      { description: payload.description, amount: amount.toString(), splitType: payload.splitType },
      groupId,
    );
  } else {
    const expense = await prisma.expense.create({
      data: {
        ...baseData,
        createdById: user.id,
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
      user.id,
      { description: payload.description, amount: amount.toString(), splitType: payload.splitType },
      groupId,
    );
  }

  revalidatePath("/");
  revalidatePath("/people");
  revalidatePath("/groups");
  revalidatePath("/occasions");
  revalidatePath(`/expenses/${expenseId}`);
  revalidatePath(`/groups/${groupId}`);
  for (const id of payload.participantIds) revalidatePath(`/people/${id}`);

  // payload.groupId (pre-resolution) reflects the user's actual choice in the form --
  // a "direct" pick still redirects to the expense, not the hidden implicit group.
  redirect(payload.groupId ? `/groups/${payload.groupId}` : `/expenses/${expenseId}`);
}

/** Tags a batch of already-existing expenses with an occasion, e.g. bundling several receipts under "Cabin Trip 2026". */
export async function bulkSetOccasionAction(expenseIds: string[], occasion: string): Promise<{ error?: string }> {
  const user = await requireUser();
  const trimmed = occasion.trim();
  if (!trimmed) return { error: "Enter an occasion name" };
  if (expenseIds.length === 0) return { error: "Pick at least one expense" };

  const expenses = await prisma.expense.findMany({ where: { id: { in: expenseIds } }, select: { id: true, groupId: true } });
  const allowed = (
    await Promise.all(expenses.map(async (e) => ((await isGroupMember(e.groupId, user.id)) ? e : null)))
  ).filter((e): e is { id: string; groupId: string } => e !== null);
  if (allowed.length === 0) return { error: "You don't have access to these expenses" };

  await Promise.all(
    allowed.map(async ({ id, groupId }) => {
      await prisma.expense.update({
        where: { id },
        data: { occasionEnc: encryptField(trimmed, groupId) },
      });
      await recordAudit("EXPENSE", id, "UPDATE", user.id, { occasion: trimmed }, groupId);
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
  if (!(await isGroupMember(expense.groupId, user.id))) return;

  const currentOccasion = expense.occasionEnc ? decryptField(expense.occasionEnc, expense.groupId) : null;

  await prisma.expense.update({ where: { id: expenseId }, data: { occasionEnc: null } });
  await recordAudit("EXPENSE", expenseId, "UPDATE", user.id, { occasion: null }, expense.groupId);

  revalidatePath("/occasions");
  if (currentOccasion) revalidatePath(`/occasions/${encodeURIComponent(currentOccasion)}`);
}

export async function deleteExpenseAction(expenseId: string, returnTo?: string): Promise<void> {
  const user = await requireUser();

  const expense = await prisma.expense.findUnique({
    where: { id: expenseId },
    include: { splits: true, group: true },
  });
  if (!expense || expense.deletedAt) return;
  if (!(await isGroupMember(expense.groupId, user.id))) return;

  const description = decryptField(expense.descriptionEnc, expense.groupId);

  await prisma.expense.update({ where: { id: expenseId }, data: { deletedAt: new Date() } });
  await recordAudit("EXPENSE", expenseId, "DELETE", user.id, { description }, expense.groupId);

  revalidatePath("/");
  revalidatePath("/people");
  revalidatePath("/groups");
  revalidatePath(`/groups/${expense.groupId}`);
  for (const split of expense.splits) revalidatePath(`/people/${split.personId}`);

  redirect(returnTo ?? (expense.group.isDirect ? "/" : `/groups/${expense.groupId}`));
}
