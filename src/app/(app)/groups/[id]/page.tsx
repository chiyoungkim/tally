import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getGroupSimplifiedDebts, getHomeCurrency } from "@/lib/balances";
import { getGroupTotalSpent } from "@/lib/stats";
import { getActivityForGroup } from "@/lib/activity";
import { requireUser } from "@/lib/session";
import { isGroupMember } from "@/lib/group-access";
import { formatMoney } from "@/lib/money";
import { ActivityFeed } from "@/components/activity-feed";
import { SearchableActivityFeed } from "@/components/searchable-activity-feed";
import { Button } from "@/components/ui/button";
import { PersonAvatar } from "@/components/person-avatar";
import { ArrowRight } from "lucide-react";
import { DefaultSplitDialog } from "./default-split-dialog";
import { GroupSettingsMenu } from "./group-settings-menu";

export default async function GroupDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();

  const group = await prisma.group.findUnique({
    where: { id },
    include: { members: { include: { person: true } } },
  });
  if (!group) notFound();
  if (!(await isGroupMember(id, user.id))) notFound();

  const [debts, homeCurrency, activity, totalSpent, allPeople] = await Promise.all([
    getGroupSimplifiedDebts(id),
    getHomeCurrency(),
    getActivityForGroup(id),
    getGroupTotalSpent(id),
    prisma.person.findMany({ where: { archivedAt: null }, orderBy: { name: "asc" } }),
  ]);

  const peopleById = new Map(group.members.map((m) => [m.personId, m.person]));

  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{group.name}</h1>
          <p className="text-sm text-muted-foreground">
            {group.members.map((m) => m.person.name).join(", ")}
          </p>
          {totalSpent.gt(0) && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              {formatMoney(totalSpent, homeCurrency)} total spent
            </p>
          )}
        </div>
        <div className="flex items-center gap-1">
          <div className="flex -space-x-2">
            {group.members.slice(0, 5).map((m) => (
              <PersonAvatar
                key={m.personId}
                id={m.personId}
                name={m.person.name}
                className="size-8 border-2 border-background"
              />
            ))}
          </div>
          <GroupSettingsMenu
            groupId={group.id}
            groupName={group.name}
            members={group.members.map((m) => ({ id: m.personId, name: m.person.name }))}
            allPeople={allPeople.map((p) => ({ id: p.id, name: p.name }))}
            currentUserId={user.id}
          />
        </div>
      </div>

      <div className="mt-4 flex gap-2">
        <Button render={<Link href={`/add?group=${group.id}`} />} nativeButton={false} size="sm">
          Add expense
        </Button>
        <Button
          render={<Link href={`/settle?group=${group.id}`} />}
          nativeButton={false}
          size="sm"
          variant="outline"
        >
          Settle up
        </Button>
        <DefaultSplitDialog
          key={`${group.defaultSplitType}-${JSON.stringify(group.defaultSplitValues)}`}
          groupId={group.id}
          members={group.members.map((m) => ({ id: m.personId, name: m.person.name }))}
          currentSplitType={(group.defaultSplitType as "PERCENTAGE" | "SHARES" | null) ?? "EQUAL"}
          currentValues={(group.defaultSplitValues as Record<string, string> | null) ?? {}}
        />
      </div>

      <div className="mt-6">
        <h2 className="mb-2 text-sm font-medium text-muted-foreground">Balances</h2>
        {debts.length === 0 ? (
          <p className="text-sm text-muted-foreground">Everyone is settled up.</p>
        ) : (
          <div className="flex flex-col gap-2 rounded-lg border p-3">
            {debts.map((debt, i) => (
              <div key={i} className="flex items-center justify-between text-sm">
                <div className="flex items-center gap-1.5">
                  <span className={debt.debtorId === user.id ? "font-medium" : ""}>
                    {peopleById.get(debt.debtorId)?.name ?? "Someone"}
                  </span>
                  <ArrowRight className="size-3.5 text-muted-foreground" />
                  <span className={debt.creditorId === user.id ? "font-medium" : ""}>
                    {peopleById.get(debt.creditorId)?.name ?? "Someone"}
                  </span>
                </div>
                <span className="font-medium">{formatMoney(debt.amount, homeCurrency)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="mt-6">
        <h2 className="mb-2 text-sm font-medium text-muted-foreground">Activity</h2>
        <SearchableActivityFeed>
          <ActivityFeed items={activity} viewerId={user.id} returnTo={`/groups/${group.id}`} />
        </SearchableActivityFeed>
      </div>
    </div>
  );
}
