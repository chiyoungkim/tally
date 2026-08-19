"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import Decimal from "decimal.js";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { isGroupMember, getOrCreateDirectGroup } from "@/lib/group-access";
import { recordAudit } from "@/lib/audit";
import { encryptRecurringFields } from "@/lib/encrypted-fields";
import { runRecurringExpenseJob } from "@/lib/recurring";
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
  participantIds: z.array(z.string()).min(1, "Pick at least one person to split with"),
  splitType: z.enum(["EQUAL", "EXACT"]),
  exactAmounts: z.record(z.string(), decimalString).optional(),
  interval: z.enum(["WEEKLY", "MONTHLY", "YEARLY"]),
  nextOccurrence: z.string().min(1),
  leadDays: z.coerce.number().int().min(0).max(30),
});

export async function saveRecurringExpenseAction(
  _prevState: string | undefined,
  formData: FormData,
): Promise<string | undefined> {
  const user = await requireUser();

  const raw = formData.get("payload");
  if (typeof raw !== "string") return "Missing form data";

  let payload: z.infer<typeof saveSchema>;
  try {
    payload = saveSchema.parse(JSON.parse(raw));
  } catch (e) {
    return e instanceof z.ZodError ? e.issues[0]?.message ?? "Invalid input" : "Invalid input";
  }

  const amount = new Decimal(payload.amount);
  if (amount.lte(0)) return "Amount must be greater than zero";

  if (payload.splitType === "EXACT") {
    const total = payload.participantIds.reduce(
      (sum, id) => sum.plus(new Decimal(payload.exactAmounts?.[id] ?? "0")),
      new Decimal(0),
    );
    if (!total.eq(amount)) return "Exact amounts must add up to the total";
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

  const splitTemplate = {
    splitType: payload.splitType,
    participantIds: payload.participantIds,
    values: payload.splitType === "EXACT" ? payload.exactAmounts : undefined,
  };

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
