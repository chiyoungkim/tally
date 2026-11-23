import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { getViewerGroupIds } from "@/lib/group-access";
import { decryptExpense, decryptPayment } from "@/lib/encrypted-fields";
import { getHomeCurrency } from "@/lib/balances";
import { formatMoney } from "@/lib/money";
import { OccasionExpenseList } from "./occasion-expense-list";
import { AddExpensesDialog } from "./add-expenses-dialog";
import Decimal from "decimal.js";
import { GameSourceLink } from "@/components/game-source-link";
import { gameSourceUrl } from "@/lib/game-palace/source";
import { getExchangeRates, toHome } from "@/lib/currency";

export default async function OccasionDetailPage({ params }: { params: Promise<{ name: string }> }) {
  const { name: encodedName } = await params;
  const name = decodeURIComponent(encodedName);
  const user = await requireUser();
  const viewerGroupIds = await getViewerGroupIds(user.id);

  const [allExpenses, homeCurrency, rates] = await Promise.all([
    prisma.expense.findMany({
      where: { deletedAt: null, status: "POSTED", groupId: { in: viewerGroupIds } },
      include: { group: true, payments: { include: { person: true } } },
      orderBy: { date: "desc" },
    }),
    getHomeCurrency(),
    getExchangeRates(),
  ]);

  // occasion is encrypted with a random IV, so exact-match filtering happens here in JS
  // after decrypting, rather than as a DB-level `where` clause -- see src/lib/occasions.ts.
  const decrypted = allExpenses.map((e) => ({
    ...decryptExpense(e),
    group: e.group,
    payments: e.payments.map((p) => ({ ...decryptPayment(p, e.groupId), person: p.person })),
  }));

  const taggedExpenses = decrypted.filter((e) => e.occasion === name);
  const candidateExpenses = decrypted.filter((e) => e.occasion !== name).slice(0, 100);

  if (taggedExpenses.length === 0) redirect("/occasions");

  const total = taggedExpenses.reduce(
    (sum, e) => sum.plus(toHome(new Decimal(e.amount), e.currency, homeCurrency, rates)),
    new Decimal(0),
  );

  // Any tagged expense that came from the Game Palace gives the occasion a back-link (prefer a linkable one).
  const sources = taggedExpenses.flatMap((e) => (e.gameSource ? [e.gameSource] : []));
  const occasionSource = sources.find((s) => gameSourceUrl(undefined, s)) ?? sources[0] ?? null;

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-semibold">{name}</h1>
      <GameSourceLink source={occasionSource} label={name} className="mt-1" />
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
            amount: e.amount,
            currency: e.currency,
            date: e.date.toISOString(),
            groupName: e.group.isDirect ? null : e.group.name,
            occasion: e.occasion,
          }))}
        />
      </div>

      <div className="mt-6">
        <OccasionExpenseList
          items={taggedExpenses.map((e) => ({
            id: e.id,
            description: e.description,
            amount: e.amount,
            currency: e.currency,
            date: e.date.toISOString(),
            groupName: e.group.isDirect ? null : e.group.name,
            payerNames: e.payments.map((p) => p.person.name),
          }))}
        />
      </div>
    </div>
  );
}
