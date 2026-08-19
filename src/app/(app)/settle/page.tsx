import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { isGroupMember } from "@/lib/group-access";
import { getPairBalance, getGroupSimplifiedDebts, getHomeCurrency } from "@/lib/balances";
import { formatMoney } from "@/lib/money";
import { SettleForm } from "./settle-form";
import { ArrowRight } from "lucide-react";

export default async function SettlePage({
  searchParams,
}: {
  searchParams: Promise<{ with?: string; group?: string; from?: string; to?: string; amount?: string }>;
}) {
  const user = await requireUser();
  const { with: withId, group: groupId, from, to, amount: amountParam } = await searchParams;
  const homeCurrency = await getHomeCurrency();

  // Direct pairing: /settle?with=personId
  if (withId) {
    const person = await prisma.person.findUnique({ where: { id: withId } });
    if (!person) return <p>Person not found.</p>;

    const balance = await getPairBalance(user.id, withId);
    const fromPersonId = balance.gt(0) ? withId : user.id;
    const toPersonId = balance.gt(0) ? user.id : withId;
    const defaultAmount = balance.abs().gt(0) ? balance.abs().toFixed(2) : "";

    return (
      <div className="mx-auto max-w-sm">
        <h1 className="text-2xl font-semibold">Settle up</h1>
        <div className="mt-6">
          <SettleForm
            fromPersonId={fromPersonId}
            toPersonId={toPersonId}
            fromName={fromPersonId === user.id ? "You" : person.name}
            toName={toPersonId === user.id ? "You" : person.name}
            amount={defaultAmount}
            currency={homeCurrency}
            returnTo={`/people/${person.id}`}
            toVenmoHandle={toPersonId === person.id ? person.venmoHandle : undefined}
            toPaypalHandle={toPersonId === person.id ? person.paypalHandle : undefined}
          />
        </div>
      </div>
    );
  }

  // Group pairing chosen: /settle?group=X&from=A&to=B&amount=Z
  if (groupId && from && to) {
    if (!(await isGroupMember(groupId, user.id))) return <p>Group not found.</p>;

    const [fromPerson, toPerson] = await Promise.all([
      prisma.person.findUnique({ where: { id: from } }),
      prisma.person.findUnique({ where: { id: to } }),
    ]);
    if (!fromPerson || !toPerson) return <p>Person not found.</p>;

    return (
      <div className="mx-auto max-w-sm">
        <h1 className="text-2xl font-semibold">Settle up</h1>
        <div className="mt-6">
          <SettleForm
            fromPersonId={from}
            toPersonId={to}
            fromName={from === user.id ? "You" : fromPerson.name}
            toName={to === user.id ? "You" : toPerson.name}
            amount={amountParam ?? ""}
            currency={homeCurrency}
            groupId={groupId}
            returnTo={`/groups/${groupId}`}
            toVenmoHandle={toPerson.venmoHandle}
            toPaypalHandle={toPerson.paypalHandle}
          />
        </div>
      </div>
    );
  }

  // Group, no pairing chosen yet: show the simplified debts to pick from
  if (groupId) {
    if (!(await isGroupMember(groupId, user.id))) return <p>Group not found.</p>;

    const [group, debts] = await Promise.all([
      prisma.group.findUnique({ where: { id: groupId }, include: { members: { include: { person: true } } } }),
      getGroupSimplifiedDebts(groupId),
    ]);
    if (!group) return <p>Group not found.</p>;

    const peopleById = new Map(group.members.map((m) => [m.personId, m.person]));

    return (
      <div className="mx-auto max-w-sm">
        <h1 className="text-2xl font-semibold">Settle up in {group.name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">Pick a debt to record as paid.</p>
        <div className="mt-4 flex flex-col gap-2">
          {debts.length === 0 && <p className="text-sm text-muted-foreground">Everyone is settled up.</p>}
          {debts.map((debt, i) => (
            <Link
              key={i}
              href={`/settle?group=${groupId}&from=${debt.debtorId}&to=${debt.creditorId}&amount=${debt.amount.toFixed(2)}`}
              className="flex items-center justify-between rounded-md border p-3 text-sm transition-colors hover:bg-muted/50"
            >
              <div className="flex items-center gap-1.5">
                <span>{peopleById.get(debt.debtorId)?.name ?? "Someone"}</span>
                <ArrowRight className="size-3.5 text-muted-foreground" />
                <span>{peopleById.get(debt.creditorId)?.name ?? "Someone"}</span>
              </div>
              <span className="font-medium">{formatMoney(debt.amount, homeCurrency)}</span>
            </Link>
          ))}
        </div>
      </div>
    );
  }

  // No target specified: pick a person to settle with
  const people = await prisma.person.findMany({ where: { id: { not: user.id } }, orderBy: { name: "asc" } });
  return (
    <div className="mx-auto max-w-sm">
      <h1 className="text-2xl font-semibold">Settle up</h1>
      <p className="mt-1 text-sm text-muted-foreground">Who did you settle with?</p>
      <div className="mt-4 flex flex-col gap-2">
        {people.map((p) => (
          <Link
            key={p.id}
            href={`/settle?with=${p.id}`}
            className="rounded-md border p-3 text-sm font-medium transition-colors hover:bg-muted/50"
          >
            {p.name}
          </Link>
        ))}
      </div>
    </div>
  );
}
