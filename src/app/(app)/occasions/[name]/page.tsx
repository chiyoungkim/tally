import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { getHomeCurrency } from "@/lib/balances";
import { formatMoney } from "@/lib/money";
import { OccasionExpenseList } from "./occasion-expense-list";
import { AddExpensesDialog } from "./add-expenses-dialog";
import Decimal from "decimal.js";
import { getExchangeRates, toHome } from "@/lib/currency";

export default async function OccasionDetailPage({ params }: { params: Promise<{ name: string }> }) {
  const { name: encodedName } = await params;
  const name = decodeURIComponent(encodedName);
  await requireUser();

  const [taggedExpenses, homeCurrency, rates, candidateExpenses] = await Promise.all([
    prisma.expense.findMany({
      where: { occasion: name, deletedAt: null },
      include: { group: true, payments: { include: { person: true } } },
      orderBy: { date: "desc" },
    }),
    getHomeCurrency(),
    getExchangeRates(),
    prisma.expense.findMany({
      where: {
        deletedAt: null,
        status: "POSTED",
        OR: [{ occasion: null }, { occasion: { not: name } }],
      },
      include: { group: true },
      orderBy: { date: "desc" },
      take: 100,
    }),
  ]);

  if (taggedExpenses.length === 0) redirect("/occasions");

  const total = taggedExpenses.reduce(
    (sum, e) => sum.plus(toHome(new Decimal(e.amount.toString()), e.currency, homeCurrency, rates)),
    new Decimal(0),
  );

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-semibold">{name}</h1>
      <p className="mt-1 text-2xl font-semibold">{formatMoney(total, homeCurrency)}</p>
      <p className="text-sm text-muted-foreground">
        {taggedExpenses.length} expense{taggedExpenses.length === 1 ? "" : "s"} tagged
      </p>

      <div className="mt-4">
        <AddExpensesDialog
          occasionName={name}
          candidates={candidateExpenses.map((e) => ({
            id: e.id,
            description: e.description,
            amount: e.amount.toString(),
            currency: e.currency,
            date: e.date.toISOString(),
            groupName: e.group?.name ?? null,
            occasion: e.occasion,
          }))}
        />
      </div>

      <div className="mt-6">
        <OccasionExpenseList
          items={taggedExpenses.map((e) => ({
            id: e.id,
            description: e.description,
            amount: e.amount.toString(),
            currency: e.currency,
            date: e.date.toISOString(),
            groupName: e.group?.name ?? null,
            payerNames: e.payments.map((p) => p.person.name),
          }))}
        />
      </div>
    </div>
  );
}
