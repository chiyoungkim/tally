import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { isGroupMember, getViewerGroupIds } from "@/lib/group-access";
import { decryptExpense, decryptPayment, decryptSplit, decryptItem } from "@/lib/encrypted-fields";
import { getHomeCurrency } from "@/lib/balances";
import { mapGroupForForm } from "@/lib/groups";
import { listOccasionNames } from "@/lib/occasions";
import { ExpenseForm, type ExpenseFormInitial } from "../../new/expense-form";

export default async function EditExpensePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();

  const expense = await prisma.expense.findUnique({
    where: { id },
    include: {
      payments: true,
      splits: true,
      items: { include: { assignments: true } },
      group: true,
    },
  });
  if (!expense || expense.deletedAt) notFound();
  if (!(await isGroupMember(expense.groupId, user.id))) notFound();

  const decrypted = decryptExpense(expense);
  const decryptedPayments = expense.payments.map((p) => decryptPayment(p, expense.groupId));
  const decryptedSplits = expense.splits.map((s) => decryptSplit(s, expense.groupId));
  const decryptedItems = expense.items.map((item) => ({
    ...decryptItem(item, expense.groupId),
    assignments: item.assignments,
  }));

  const viewerGroupIds = await getViewerGroupIds(user.id);
  const [people, groups, homeCurrency, occasionSuggestions] = await Promise.all([
    prisma.person.findMany({ where: { id: { not: user.id } }, orderBy: { name: "asc" } }),
    prisma.group.findMany({
      where: { members: { some: { personId: user.id } }, archivedAt: null, isDirect: false },
      include: { members: true },
      orderBy: { createdAt: "desc" },
    }),
    getHomeCurrency(),
    listOccasionNames(viewerGroupIds),
  ]);

  const initialExpense: ExpenseFormInitial = {
    expenseId: decrypted.id,
    description: decrypted.description,
    amount: decrypted.amount,
    currency: decrypted.currency,
    date: decrypted.date.toISOString().slice(0, 10),
    category: decrypted.category,
    groupId: expense.group.isDirect ? null : decrypted.groupId,
    participantIds: decryptedSplits.map((s) => s.personId),
    payers: decryptedPayments.map((p) => ({ personId: p.personId, amount: p.amount })),
    splitType: decrypted.splitType,
    exactAmounts:
      decrypted.splitType === "EXACT" ? Object.fromEntries(decryptedSplits.map((s) => [s.personId, s.amount])) : {},
    percentages:
      decrypted.splitType === "PERCENTAGE"
        ? Object.fromEntries(decryptedSplits.map((s) => [s.personId, s.shareValue ?? "0"]))
        : {},
    shares:
      decrypted.splitType === "SHARES"
        ? Object.fromEntries(decryptedSplits.map((s) => [s.personId, s.shareValue ?? "0"]))
        : {},
    items: decryptedItems.map((item) => ({
      description: item.description,
      amount: item.amount,
      assignedPersonIds: item.assignments.map((a) => a.personId),
    })),
    taxAmount: decrypted.taxAmount ?? "",
    tipAmount: decrypted.tipAmount ?? "",
    notes: decrypted.notes ?? "",
    receiptUrl: decrypted.receiptUrl ?? undefined,
    occasion: decrypted.occasion ?? "",
  };

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-semibold">Edit expense</h1>
      <div className="mt-6">
        <ExpenseForm
          people={people.map((p) => ({ id: p.id, name: p.name }))}
          groups={groups.map(mapGroupForForm)}
          currentUserId={user.id}
          homeCurrency={homeCurrency}
          blobConfigured={Boolean(process.env.BLOB_READ_WRITE_TOKEN)}
          initialExpense={initialExpense}
          occasionSuggestions={occasionSuggestions}
        />
      </div>
    </div>
  );
}
