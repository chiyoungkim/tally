import { addWeeks, addMonths, addYears, subDays, isBefore, isEqual } from "date-fns";
import Decimal from "decimal.js";
import { prisma } from "./prisma";
import { equalSplit, sharesSplit, percentageSplit, itemizedSplit, sumDecimals } from "./split";
import {
  decryptRecurring,
  encryptExpenseFields,
  encryptPaymentFields,
  encryptSplitFields,
  encryptItemFields,
} from "./encrypted-fields";
import type { RecurrenceInterval } from "@prisma/client";

export type SplitTemplateItem = { description: string; amount: string; assignedPersonIds: string[] };

export type SplitTemplate = {
  splitType: "EQUAL" | "EXACT" | "PERCENTAGE" | "SHARES" | "ITEMIZED";
  // Only meaningful when splitType === "EQUAL". Absent (old rows, or FIXED) == today's explicit-list
  // behavior. "GROUP" means participantIds is [] and the real list is re-resolved from current, active
  // GroupMember rows every time a draft is created (see resolveParticipantIds) -- never frozen.
  participantMode?: "FIXED" | "GROUP";
  participantIds: string[];
  values?: Record<string, string>; // EXACT/PERCENTAGE/SHARES per-person values
  items?: SplitTemplateItem[]; // ITEMIZED only
  taxAmount?: string; // ITEMIZED only
  tipAmount?: string; // ITEMIZED only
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

/**
 * Resolves the real participant list at draft-creation time. Only the Equal+Group combination ever
 * re-queries membership -- every other template uses its frozen, explicitly-chosen participantIds, at
 * zero extra query cost. Note this only runs once, when the draft is created (leadDays before it
 * posts) -- not re-checked again right before posting, consistent with the existing draft-then-post
 * model (a stale draft is editable by hand before it posts, same as any other field).
 */
async function resolveParticipantIds(template: SplitTemplate, groupId: string): Promise<string[]> {
  if (template.splitType === "EQUAL" && template.participantMode === "GROUP") {
    const members = await prisma.groupMember.findMany({
      where: { groupId, person: { archivedAt: null } },
      select: { personId: true },
    });
    return members.map((m) => m.personId);
  }
  return template.participantIds;
}

function computeTemplateSplits(template: SplitTemplate, amount: Decimal, participantIds: string[]): Map<string, Decimal> {
  const values = template.values ?? {};
  switch (template.splitType) {
    case "EXACT":
      return new Map(participantIds.map((id) => [id, new Decimal(values[id] ?? "0")]));
    case "PERCENTAGE": {
      const entries = new Map(participantIds.map((id) => [id, new Decimal(values[id] ?? "0")]));
      return percentageSplit(amount, entries);
    }
    case "SHARES": {
      const entries = new Map(participantIds.map((id) => [id, new Decimal(values[id] ?? "1")]));
      return sharesSplit(amount, entries);
    }
    case "ITEMIZED": {
      const items = (template.items ?? []).map((i) => ({
        amount: new Decimal(i.amount),
        assignedPersonIds: i.assignedPersonIds,
      }));
      return itemizedSplit(items, new Decimal(template.taxAmount ?? "0"), new Decimal(template.tipAmount ?? "0"));
    }
    case "EQUAL":
    default:
      return equalSplit(amount, participantIds);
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
    const groupId = template.groupId;
    const participantIds = await resolveParticipantIds(splitTemplate, groupId);
    const splits = computeTemplateSplits(splitTemplate, amount, participantIds);
    if (sumDecimals(splits.values()).eq(0)) continue;

    const amountStr = amount.toString();
    const isItemized = splitTemplate.splitType === "ITEMIZED";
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
        ...encryptExpenseFields(groupId, {
          description: decryptedTemplate.description,
          amount: amountStr,
          taxAmount: isItemized ? (splitTemplate.taxAmount ?? null) : null,
          tipAmount: isItemized ? (splitTemplate.tipAmount ?? null) : null,
        }),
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
        items: isItemized
          ? {
              create: (splitTemplate.items ?? []).map((item) => ({
                ...encryptItemFields(groupId, item.description, item.amount),
                assignments: { create: item.assignedPersonIds.map((personId) => ({ personId })) },
              })),
            }
          : undefined,
      },
    });
    drafted++;
  }

  return { posted, drafted };
}
