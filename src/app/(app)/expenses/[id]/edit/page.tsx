import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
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
    },
  });
  if (!expense || expense.deletedAt) notFound();

  const [people, groups, homeCurrency, occasionSuggestions] = await Promise.all([
    prisma.person.findMany({ where: { id: { not: user.id } }, orderBy: { name: "asc" } }),
    prisma.group.findMany({
      where: { members: { some: { personId: user.id } }, archivedAt: null },
      include: { members: true },
      orderBy: { createdAt: "desc" },
    }),
    getHomeCurrency(),
    listOccasionNames(),
  ]);

  const initialExpense: ExpenseFormInitial = {
    expenseId: expense.id,
    description: expense.description,
    amount: expense.amount.toString(),
    currency: expense.currency,
    date: expense.date.toISOString().slice(0, 10),
    category: expense.category,
    groupId: expense.groupId,
    participantIds: expense.splits.map((s) => s.personId),
    payers: expense.payments.map((p) => ({ personId: p.personId, amount: p.amount.toString() })),
    splitType: expense.splitType,
    exactAmounts:
      expense.splitType === "EXACT"
        ? Object.fromEntries(expense.splits.map((s) => [s.personId, s.amount.toString()]))
        : {},
    percentages:
      expense.splitType === "PERCENTAGE"
        ? Object.fromEntries(expense.splits.map((s) => [s.personId, s.shareValue?.toString() ?? "0"]))
        : {},
    shares:
      expense.splitType === "SHARES"
        ? Object.fromEntries(expense.splits.map((s) => [s.personId, s.shareValue?.toString() ?? "0"]))
        : {},
    items: expense.items.map((item) => ({
      description: item.description,
      amount: item.amount.toString(),
      assignedPersonIds: item.assignments.map((a) => a.personId),
    })),
    taxAmount: expense.taxAmount?.toString() ?? "",
    tipAmount: expense.tipAmount?.toString() ?? "",
    notes: expense.notes ?? "",
    receiptUrl: expense.receiptUrl ?? undefined,
    occasion: expense.occasion ?? "",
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
