import { z } from "zod";
import Decimal from "decimal.js";
import { prisma } from "./prisma";
import { recordAudit } from "./audit";
import { equalSplit, sharesSplit, percentageSplit, sumDecimals } from "./split";
import { CATEGORIES } from "./categories";
import { isGroupMember, getOrCreateDirectGroup } from "./group-access";
import { encryptExpenseFields, encryptPaymentFields, encryptSplitFields } from "./encrypted-fields";
import type { Category, SplitType } from "@prisma/client";

const decimalString = z.string().refine((v) => !new Decimal(v || "0").isNaN(), "Invalid amount");

export const quickAddSchema = z
  .object({
    amount: z.coerce.number().positive("Enter an amount").optional(),
    description: z.string().trim().min(1, "Add a short description").max(200),
    targetType: z.enum(["person", "group"]),
    targetId: z.string().min(1, "Pick who this is with"),
    category: z.enum(CATEGORIES as [string, ...string[]]),
    splitType: z.enum(["EQUAL", "EXACT", "PERCENTAGE", "SHARES"]).default("EQUAL"),
    splitValues: z.record(z.string(), decimalString).optional(),
    /** Group targets only -- who to actually split with, a subset of the group's membership.
     * Always re-validated server-side against real membership, never trusted as-is. */
    participantIds: z.array(z.string()).optional(),
    /** Receipt-first flow: the amount isn't known yet, filled in later by finalizeReceiptScanAction. */
    receiptUrl: z.string().optional(),
    pendingReceiptScan: z.boolean().optional(),
  })
  .refine((v) => v.pendingReceiptScan || v.amount !== undefined, { message: "Enter an amount", path: ["amount"] })
  .refine((v) => !v.pendingReceiptScan || v.splitType !== "EXACT", {
    message: "Exact amounts aren't available until the receipt total is known",
    path: ["splitType"],
  });

export type QuickAddInput = z.infer<typeof quickAddSchema>;

/** Shared by the quick-add server action and the offline-sync API route. */
export async function quickAddExpense(
  userId: string,
  input: QuickAddInput,
): Promise<{ error?: string; expenseId?: string; groupId?: string; targetId?: string }> {
  const { amount, description, targetType, targetId, category, splitType, splitValues, receiptUrl, pendingReceiptScan } =
    input;

  let participantIds: string[];
  let groupId: string;

  if (targetType === "group") {
    if (!(await isGroupMember(targetId, userId))) return { error: "You're not a member of that group." };
    const members = await prisma.groupMember.findMany({ where: { groupId: targetId } });
    if (members.length === 0) return { error: "That group has no members." };
    const memberIds = new Set(members.map((m) => m.personId));

    // Never trust a caller-supplied participant list wholesale -- intersect against real
    // membership. Falls back to the full group when no list is supplied (e.g. offline-queued
    // expenses from before this feature existed).
    participantIds = input.participantIds
      ? input.participantIds.filter((id) => memberIds.has(id))
      : Array.from(memberIds);
    if (participantIds.length === 0) return { error: "Include at least one person" };

    groupId = targetId;
  } else {
    if (targetId === userId) return { error: "Pick someone other than yourself." };
    participantIds = [userId, targetId];
    groupId = await getOrCreateDirectGroup(userId, targetId);
  }

  const amountDecimal = pendingReceiptScan ? new Decimal(0) : new Decimal(amount!).toDecimalPlaces(2);

  let splits: Map<string, Decimal>;
  switch (splitType) {
    case "EXACT": {
      const entries = participantIds.map((id) => [id, new Decimal(splitValues?.[id] ?? "0")] as const);
      const total = sumDecimals(entries.map(([, v]) => v));
      if (!total.eq(amountDecimal)) return { error: "Exact amounts must add up to the total" };
      splits = new Map(entries);
      break;
    }
    case "PERCENTAGE": {
      const entries = participantIds.map((id) => [id, new Decimal(splitValues?.[id] ?? "0")] as const);
      const total = sumDecimals(entries.map(([, v]) => v));
      if (!total.eq(100)) return { error: "Percentages must add up to 100" };
      splits = percentageSplit(amountDecimal, new Map(entries));
      break;
    }
    case "SHARES": {
      const entries = participantIds.map((id) => [id, new Decimal(splitValues?.[id] ?? "0")] as const);
      const total = sumDecimals(entries.map(([, v]) => v));
      if (total.lte(0)) return { error: "Add at least one share" };
      splits = sharesSplit(amountDecimal, new Map(entries));
      break;
    }
    case "EQUAL":
    default:
      splits = equalSplit(amountDecimal, participantIds);
      break;
  }

  const amountStr = amountDecimal.toString();
  const expense = await prisma.expense.create({
    data: {
      date: new Date(),
      category: category as Category,
      splitType: splitType as SplitType,
      groupId,
      createdById: userId,
      pendingReceiptScan: pendingReceiptScan ?? false,
      ...encryptExpenseFields(groupId, { description, amount: amountStr, receiptUrl }),
      payments: {
        create: [
          {
            personId: userId,
            ...encryptPaymentFields(groupId, amountStr),
          },
        ],
      },
      splits: {
        create: Array.from(splits.entries()).map(([personId, amt]) => {
          const shareValue =
            splitType === "PERCENTAGE" || splitType === "SHARES" ? (splitValues?.[personId] ?? null) : null;
          return {
            personId,
            ...encryptSplitFields(groupId, amt.toString(), shareValue),
          };
        }),
      },
    },
  });

  await recordAudit(
    "EXPENSE",
    expense.id,
    "CREATE",
    userId,
    { description, amount: amountStr, quickAdd: true },
    groupId,
  );

  return { expenseId: expense.id, groupId, targetId };
}
