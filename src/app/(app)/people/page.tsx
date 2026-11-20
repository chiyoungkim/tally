import { prisma } from "@/lib/prisma";
import { getPersonBalances, getHomeCurrency } from "@/lib/balances";
import { requireUser } from "@/lib/session";
import { gpConfigured } from "@/lib/game-palace/config";
import { AddPersonDialog } from "./add-person-dialog";
import { PeopleList } from "./people-list";

export default async function PeoplePage() {
  const user = await requireUser();
  const [people, balances, homeCurrency] = await Promise.all([
    prisma.person.findMany({
      orderBy: { name: "asc" },
      include: { accounts: { where: { provider: "google" }, select: { id: true }, take: 1 } },
    }),
    getPersonBalances(user.id),
    getHomeCurrency(),
  ]);

  const balanceByPersonId = new Map(balances.map((b) => [b.counterpartyId, b.netOwedToYou]));
  const others = people.filter((p) => p.id !== user.id);

  const rows = others.map((person) => ({
    id: person.id,
    name: person.name,
    email: person.email,
    isGhost: person.isGhost,
    hasPassword: Boolean(person.passwordHash),
    googleLinked: person.accounts.length > 0,
    gamePalaceUserId: person.gamePalaceUserId,
    archivedAt: person.archivedAt?.toISOString() ?? null,
    role: person.role,
    venmoHandle: person.venmoHandle,
    paypalHandle: person.paypalHandle,
    netAmount: balanceByPersonId.get(person.id)?.toNumber() ?? 0,
  }));

  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">People</h1>
        <AddPersonDialog />
      </div>

      <div className="mt-6">
        <PeopleList people={rows} homeCurrency={homeCurrency} isAdmin={user.role === "ADMIN"} gpConfigured={gpConfigured()} />
      </div>
    </div>
  );
}
