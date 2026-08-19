import Link from "next/link";
import Decimal from "decimal.js";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { getGroupSimplifiedDebts, getHomeCurrency } from "@/lib/balances";
import { CreateGroupDialog } from "./create-group-dialog";
import { GroupsList } from "./groups-list";

export default async function GroupsPage({
  searchParams,
}: {
  searchParams: Promise<{ archived?: string }>;
}) {
  const user = await requireUser();
  const { archived: showArchived } = await searchParams;
  const isArchivedView = showArchived === "true";

  const [groups, people, homeCurrency] = await Promise.all([
    prisma.group.findMany({
      where: {
        members: { some: { personId: user.id } },
        archivedAt: isArchivedView ? { not: null } : null,
        isDirect: false,
      },
      include: { members: { include: { person: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.person.findMany({ where: { id: { not: user.id }, archivedAt: null }, orderBy: { name: "asc" } }),
    getHomeCurrency(),
  ]);

  const rows = await Promise.all(
    groups.map(async (group) => {
      const debts = await getGroupSimplifiedDebts(group.id);
      const yourNet = debts.reduce((sum, d) => {
        if (d.creditorId === user.id) return sum.plus(d.amount);
        if (d.debtorId === user.id) return sum.minus(d.amount);
        return sum;
      }, new Decimal(0));
      return {
        id: group.id,
        name: group.name,
        memberCount: group.members.length,
        yourNet: yourNet.toNumber(),
      };
    }),
  );

  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{isArchivedView ? "Archived groups" : "Groups"}</h1>
        {!isArchivedView && <CreateGroupDialog people={people} />}
      </div>

      <div className="mt-6">
        <GroupsList groups={rows} homeCurrency={homeCurrency} isArchivedView={isArchivedView} />
      </div>

      <Link
        href={isArchivedView ? "/groups" : "/groups?archived=true"}
        className="mt-6 inline-block text-sm text-muted-foreground underline"
      >
        {isArchivedView ? "Back to active groups" : "View archived groups"}
      </Link>
    </div>
  );
}
