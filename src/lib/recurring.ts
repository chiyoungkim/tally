import { addWeeks, addMonths, addYears, subDays, isBefore, isEqual } from "date-fns";
import Decimal from "decimal.js";
import { prisma } from "./prisma";
import { equalSplit, sharesSplit, percentageSplit, sumDecimals } from "./split";
import { decryptRecurring, encryptExpenseFields, encryptPaymentFields, encryptSplitFields } from "./encrypted-fields";
import type { RecurrenceInterval } from "@prisma/client";

export type SplitTemplate = {
  splitType: "EQUAL" | "EXACT" | "PERCENTAGE" | "SHARES";
  participantIds: string[];
  values?: Record<string, string>;
};

export function advanceDate(date: Date, interval: RecurrenceInterval): Date {
  switch (interval) {
    case "WEEKLY":
      return addWeeks(date, 1);
    case "MONTHLY":
      return addMonths(date, 1);
    case "YEARLY":
      return addYears(date, 1);
  }
}

function computeTemplateSplits(template: SplitTemplate, amount: Decimal): Map<string, Decimal> {
  const values = template.values ?? {};
  switch (template.splitType) {
    case "EXACT":
      return new Map(template.participantIds.map((id) => [id, new Decimal(values[id] ?? "0")]));
    case "PERCENTAGE": {
      const entries = new Map(template.participantIds.map((id) => [id, new Decimal(values[id] ?? "0")]));
      return percentageSplit(amount, entries);
    }
    case "SHARES": {
      const entries = new Map(template.participantIds.map((id) => [id, new Decimal(values[id] ?? "1")]));
      return sharesSplit(amount, entries);
    }
    case "EQUAL":
    default:
      return equalSplit(amount, template.participantIds);
  }
}

/**
 * Runs the daily recurring-expense job:
 *  1. Auto-posts any DRAFT expense whose date has arrived, and advances its
 *     template's nextOccurrence.
 *  2. Creates a new DRAFT expense for any active template due within its
 *     lead time, so it's editable before it posts.
 */
export async function runRecurringExpenseJob(now: Date = new Date()) {
  let posted = 0;
  let drafted = 0;

  const duePendingDrafts = await prisma.expense.findMany({
    where: { status: "DRAFT", recurringExpenseId: { not: null }, date: { lte: now } },
  });

  for (const draft of duePendingDrafts) {
    await prisma.expense.update({ where: { id: draft.id }, data: { status: "POSTED" } });
    posted++;

    const template = await prisma.recurringExpense.findUnique({ where: { id: draft.recurringExpenseId! } });
    if (template && (isBefore(template.nextOccurrence, draft.date) || isEqual(template.nextOccurrence, draft.date))) {
      await prisma.recurringExpense.update({
        where: { id: template.id },
        data: { nextOccurrence: advanceDate(template.nextOccurrence, template.interval) },
      });
    }
  }

  const activeTemplates = await prisma.recurringExpense.findMany({ where: { active: true } });

  for (const template of activeTemplates) {
    const draftCutoff = subDays(template.nextOccurrence, template.leadDays);
    if (isBefore(now, draftCutoff)) continue;

    const existing = await prisma.expense.findFirst({
      where: { recurringExpenseId: template.id, date: template.nextOccurrence },
    });
    if (existing) continue;

    const decryptedTemplate = decryptRecurring(template);
    const splitTemplate = decryptedTemplate.splitTemplate as unknown as SplitTemplate;
    const amount = new Decimal(decryptedTemplate.amount);
    const splits = computeTemplateSplits(splitTemplate, amount);
    if (sumDecimals(splits.values()).eq(0)) continue;

    const groupId = template.groupId;
    const amountStr = amount.toString();
    await prisma.expense.create({
      data: {
        currency: template.currency,
        date: template.nextOccurrence,
        category: template.category,
        splitType: splitTemplate.splitType,
        status: "DRAFT",
        groupId,
        recurringExpenseId: template.id,
        createdById: template.payerId,
        ...encryptExpenseFields(groupId, { description: decryptedTemplate.description, amount: amountStr }),
        payments: {
          create: [
            {
              personId: template.payerId,
              ...encryptPaymentFields(groupId, amountStr),
            },
          ],
        },
        splits: {
          create: Array.from(splits.entries()).map(([personId, amt]) => ({
            personId,
            ...encryptSplitFields(groupId, amt.toString()),
          })),
        },
      },
    });
    drafted++;
  }

  return { posted, drafted };
}
