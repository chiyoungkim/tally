"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { isGroupMember } from "@/lib/group-access";
import { recordAudit } from "@/lib/audit";
import { encryptField, decryptField } from "@/lib/crypto";
import { expensePayloadSchema, saveExpense, revalidateExpensePaths, type ExpensePayload } from "@/lib/expense-service";
import { pickGameSource } from "@/lib/game-palace/source";

export async function saveExpenseAction(
  _prevState: string | undefined,
  formData: FormData,
): Promise<string | undefined> {
  const user = await requireUser();

  const raw = formData.get("payload");
  if (typeof raw !== "string") return "Missing form data";

  let payload: ExpensePayload;
  try {
    payload = expensePayloadSchema.parse(JSON.parse(raw));
  } catch (e) {
    return e instanceof z.ZodError ? e.issues[0]?.message ?? "Invalid input" : "Invalid input";
  }

  // Back-link to the Game Palace item this was split from (new expenses only; validated, plaintext).
  const gameSource = pickGameSource(formData.get("gpSource"), Boolean(payload.expenseId));

  const result = await saveExpense(user.id, payload, { gameSource });
  if ("error" in result) return result.error;

  revalidateExpensePaths(result.expenseId, result.groupId, payload.participantIds);

  // payload.groupId (pre-resolution) reflects the user's actual choice in the form --
  // a "direct" pick still redirects to the expense, not the hidden implicit group.
  redirect(payload.groupId ? `/groups/${payload.groupId}` : `/expenses/${result.expenseId}`);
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
