"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import Decimal from "decimal.js";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { isGroupMember, getOrCreateDirectGroup } from "@/lib/group-access";
import { recordAudit } from "@/lib/audit";
import { encryptRecurringFields } from "@/lib/encrypted-fields";
import { runRecurringExpenseJob, type SplitTemplate } from "@/lib/recurring";
import { computeValidatedSplits, type SplitInput } from "@/lib/split";
import { CATEGORIES } from "@/lib/categories";
import type { Category } from "@prisma/client";

const decimalString = z.string().refine((v) => !new Decimal(v || "0").isNaN(), "Invalid amount");

const saveSchema = z.object({
  templateId: z.string().optional(),
  description: z.string().trim().min(1, "Add a description").max(200),
  amount: decimalString,
  currency: z.string().length(3),
  category: z.enum(CATEGORIES as [string, ...string[]]),
  groupId: z.string().optional(),
  payerId: z.string().min(1),
  participantMode: z.enum(["FIXED", "GROUP"]).default("FIXED"),
  participantIds: z.array(z.string()),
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
  interval: z.enum(["WEEKLY", "MONTHLY", "YEARLY"]),
  nextOccurrence: z.string().min(1),
  leadDays: z.coerce.number().int().min(0).max(30),
});

type Payload = z.infer<typeof saveSchema>;

function buildSplitTemplate(payload: Payload): SplitTemplate {
  if (payload.splitType === "EQUAL") {
    return {
      splitType: "EQUAL",
      participantMode: payload.participantMode,
      participantIds: payload.participantMode === "GROUP" ? [] : payload.participantIds,
    };
  }
  if (payload.splitType === "ITEMIZED") {
    return {
      splitType: "ITEMIZED",
      participantIds: payload.participantIds,
      items: payload.items ?? [],
      taxAmount: payload.taxAmount,
      tipAmount: payload.tipAmount,
    };
  }
  return {
    splitType: payload.splitType,
    participantIds: payload.participantIds,
    values:
      payload.splitType === "EXACT"
        ? payload.exactAmounts
        : payload.splitType === "PERCENTAGE"
          ? payload.percentages
          : payload.shares,
  };
}

export async function saveRecurringExpenseAction(
  _prevState: string | undefined,
  formData: FormData,
): Promise<string | undefined> {
  const user = await requireUser();

  const raw = formData.get("payload");
  if (typeof raw !== "string") return "Missing form data";

  let payload: Payload;
  try {
    payload = saveSchema.parse(JSON.parse(raw));
  } catch (e) {
    return e instanceof z.ZodError ? e.issues[0]?.message ?? "Invalid input" : "Invalid input";
  }

  const amount = new Decimal(payload.amount);
  if (amount.lte(0)) return "Amount must be greater than zero";

  const isWholeGroup = payload.splitType === "EQUAL" && payload.participantMode === "GROUP";
  if (payload.participantMode === "GROUP" && payload.splitType !== "EQUAL") {
    return "Whole-group participants only work with an equal split";
  }
  if (payload.participantMode === "GROUP" && !payload.groupId) {
    return "Whole-group participants require selecting a group";
  }
  if (!isWholeGroup && payload.participantIds.length === 0) {
    return "Pick at least one person to split with";
  }

  if (!isWholeGroup) {
    const splitInput: SplitInput =
      payload.splitType === "ITEMIZED"
        ? { splitType: "ITEMIZED", items: payload.items ?? [], taxAmount: payload.taxAmount, tipAmount: payload.tipAmount }
        : payload.splitType === "EXACT"
          ? { splitType: "EXACT", participantIds: payload.participantIds, exactAmounts: payload.exactAmounts ?? {} }
          : payload.splitType === "PERCENTAGE"
            ? { splitType: "PERCENTAGE", participantIds: payload.participantIds, percentages: payload.percentages ?? {} }
            : payload.splitType === "SHARES"
              ? { splitType: "SHARES", participantIds: payload.participantIds, shares: payload.shares ?? {} }
              : { splitType: "EQUAL", participantIds: payload.participantIds };
    const result = computeValidatedSplits(splitInput, amount);
    if (typeof result === "string") return result;
  }

  const dayOfPeriod =
    payload.interval === "WEEKLY" ? new Date(payload.nextOccurrence).getDay() : new Date(payload.nextOccurrence).getDate();

  if (payload.templateId) {
    const existing = await prisma.recurringExpense.findUnique({ where: { id: payload.templateId } });
    if (!existing) return "Recurring expense not found";
    if (!(await isGroupMember(existing.groupId, user.id))) return "You don't have access to this recurring expense";
  }

  let groupId: string;
  if (payload.groupId) {
    if (!(await isGroupMember(payload.groupId, user.id))) return "You're not a member of this group";
    groupId = payload.groupId;
  } else {
    const peopleInvolved = new Set([payload.payerId, ...payload.participantIds]);
    if (peopleInvolved.size !== 2) {
      return "Direct recurring expenses are between exactly two people — create a group for more";
    }
    const [personAId, personBId] = Array.from(peopleInvolved);
    groupId = await getOrCreateDirectGroup(personAId, personBId);
  }

  const splitTemplate = buildSplitTemplate(payload);

  const data = {
    currency: payload.currency,
    category: payload.category as Category,
    groupId,
    payerId: payload.payerId,
    interval: payload.interval,
    dayOfPeriod,
    nextOccurrence: new Date(payload.nextOccurrence),
    leadDays: payload.leadDays,
    ...encryptRecurringFields(groupId, payload.description, amount.toString(), splitTemplate),
  };

  if (payload.templateId) {
    await prisma.recurringExpense.update({ where: { id: payload.templateId }, data });
    await recordAudit(
      "RECURRING_EXPENSE",
      payload.templateId,
      "UPDATE",
      user.id,
      { description: payload.description, amount: amount.toString() },
      groupId,
    );
  } else {
    const template = await prisma.recurringExpense.create({ data });
    await recordAudit(
      "RECURRING_EXPENSE",
      template.id,
      "CREATE",
      user.id,
      { description: payload.description, amount: amount.toString() },
      groupId,
    );
  }

  revalidatePath("/recurring");
}

export async function toggleRecurringExpenseAction(id: string, active: boolean): Promise<void> {
  const user = await requireUser();
  const existing = await prisma.recurringExpense.findUnique({ where: { id } });
  if (!existing) return;
  if (!(await isGroupMember(existing.groupId, user.id))) return;

  await prisma.recurringExpense.update({ where: { id }, data: { active } });
  await recordAudit("RECURRING_EXPENSE", id, "UPDATE", user.id, { active }, existing.groupId);
  revalidatePath("/recurring");
}

export async function deleteRecurringExpenseAction(id: string): Promise<void> {
  const user = await requireUser();
  const existing = await prisma.recurringExpense.findUnique({ where: { id } });
  if (!existing) return;
  if (!(await isGroupMember(existing.groupId, user.id))) return;

  await prisma.recurringExpense.delete({ where: { id } });
  await recordAudit("RECURRING_EXPENSE", id, "DELETE", user.id, {}, existing.groupId);
  revalidatePath("/recurring");
}

export async function runRecurringJobNowAction(): Promise<void> {
  await requireUser();
  await runRecurringExpenseJob();
  revalidatePath("/recurring");
  revalidatePath("/");
  revalidatePath("/people");
  revalidatePath("/groups");
}
