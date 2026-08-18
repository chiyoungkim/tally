import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { getPersonBalances, sumNetBalance, getHomeCurrency } from "@/lib/balances";
import { getUserSpendingThisMonth } from "@/lib/stats";
import { formatMoney } from "@/lib/money";
import { Card, CardContent } from "@/components/ui/card";
import { PersonAvatar } from "@/components/person-avatar";
import { Button } from "@/components/ui/button";
import { Plus, Download } from "lucide-react";

export default async function DashboardPage() {
  const user = await requireUser();
  const [balances, homeCurrency, people, spentThisMonth] = await Promise.all([
    getPersonBalances(user.id),
    getHomeCurrency(),
    prisma.person.findMany(),
    getUserSpendingThisMonth(user.id),
  ]);

  const peopleById = new Map(people.map((p) => [p.id, p]));
  const total = sumNetBalance(balances);
  const nonZero = balances
    .filter((b) => !b.netOwedToYou.eq(0))
    .sort((a, b) => b.netOwedToYou.abs().minus(a.netOwedToYou.abs()).toNumber());

  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex justify-end">
        <Link href="/export" className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
          <Download className="size-3.5" />
          Export CSV
        </Link>
      </div>
      <div className="mt-2 rounded-lg border p-6 text-center">
        <p className="text-sm text-muted-foreground">
          {total.eq(0) ? "You're all settled up" : total.gt(0) ? "You are owed" : "You owe"}
        </p>
        {!total.eq(0) && (
          <p className={total.gt(0) ? "text-3xl font-semibold text-emerald-600" : "text-3xl font-semibold text-red-600"}>
            {formatMoney(total.abs(), homeCurrency)}
          </p>
        )}
        <Button render={<Link href="/add" />} nativeButton={false} className="mt-4">
          <Plus className="size-4" />
          Add expense
        </Button>
        {spentThisMonth.gt(0) && (
          <p className="mt-3 text-xs text-muted-foreground">
            You&apos;ve spent {formatMoney(spentThisMonth, homeCurrency)} this month
          </p>
        )}
      </div>

      <div className="mt-6 flex flex-col gap-2">
        {nonZero.length === 0 && (
          <p className="text-center text-sm text-muted-foreground">No open balances.</p>
        )}
        {nonZero.map((b) => {
          const person = peopleById.get(b.counterpartyId);
          if (!person) return null;
          const owesYou = b.netOwedToYou.gt(0);
          return (
            <Link key={b.counterpartyId} href={`/people/${b.counterpartyId}`}>
              <Card className="transition-colors hover:bg-muted/50">
                <CardContent className="flex items-center justify-between py-3">
                  <div className="flex items-center gap-3">
                    <PersonAvatar id={person.id} name={person.name} />
                    <span className="font-medium">{person.name}</span>
                  </div>
                  <div className="text-right">
                    <div className={owesYou ? "text-sm font-medium text-emerald-600" : "text-sm font-medium text-red-600"}>
                      {formatMoney(b.netOwedToYou.abs(), homeCurrency)}
                    </div>
                    <div className="text-xs text-muted-foreground">{owesYou ? "owes you" : "you owe"}</div>
                  </div>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
