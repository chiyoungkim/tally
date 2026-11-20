import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getPairBalance, getHomeCurrency } from "@/lib/balances";
import { getActivityForPair } from "@/lib/activity";
import { requireUser } from "@/lib/session";
import { formatMoney } from "@/lib/money";
import { ActivityFeed } from "@/components/activity-feed";
import { SearchableActivityFeed } from "@/components/searchable-activity-feed";
import { Button } from "@/components/ui/button";
import { PersonAvatar } from "@/components/person-avatar";
import { Badge } from "@/components/ui/badge";
import { gpConfigured } from "@/lib/game-palace/config";
import { PersonSettingsMenu } from "../person-settings-menu";

export default async function PersonDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();

  const person = await prisma.person.findUnique({
    where: { id },
    include: { accounts: { where: { provider: "google" }, select: { id: true }, take: 1 } },
  });
  if (!person) notFound();

  const [net, homeCurrency, activity] = await Promise.all([
    getPairBalance(user.id, id),
    getHomeCurrency(),
    getActivityForPair(user.id, id),
  ]);

  const owesYou = net.gt(0);
  const youOwe = net.lt(0);

  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <PersonAvatar id={person.id} name={person.name} className="size-12" />
          <div>
            <h1 className="text-2xl font-semibold">{person.name}</h1>
            <div className="mt-0.5 flex gap-1">
              {person.role === "ADMIN" && <Badge variant="secondary">Admin</Badge>}
              {person.accounts.length > 0 && <Badge variant="secondary">Signs in with Google</Badge>}
              {person.isGhost && <Badge variant="secondary">Ghost</Badge>}
              {person.archivedAt && <Badge variant="secondary">Archived</Badge>}
            </div>
          </div>
        </div>
        {user.role === "ADMIN" && (
          <PersonSettingsMenu
            person={{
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
            }}
            navigateOnDelete="/people"
            gpConfigured={gpConfigured()}
          />
        )}
      </div>

      <div className="mt-6 rounded-lg border p-4 text-center">
        {net.eq(0) ? (
          <p className="text-muted-foreground">You&apos;re settled up</p>
        ) : (
          <>
            <p className={owesYou ? "text-2xl font-semibold text-emerald-600" : "text-2xl font-semibold text-red-600"}>
              {formatMoney(net.abs(), homeCurrency)}
            </p>
            <p className="text-sm text-muted-foreground">
              {owesYou ? `${person.name} owes you` : youOwe ? `you owe ${person.name}` : ""}
            </p>
          </>
        )}
        <div className="mt-4 flex justify-center gap-2">
          <Button render={<Link href={`/add?with=${person.id}`} />} nativeButton={false} size="sm">
            Add expense
          </Button>
          <Button
            render={<Link href={`/settle?with=${person.id}`} />}
            nativeButton={false}
            size="sm"
            variant="outline"
          >
            Settle up
          </Button>
        </div>
      </div>

      <div className="mt-6">
        <h2 className="mb-2 text-sm font-medium text-muted-foreground">Activity</h2>
        <SearchableActivityFeed>
          <ActivityFeed items={activity} viewerId={user.id} returnTo={`/people/${person.id}`} />
        </SearchableActivityFeed>
      </div>
    </div>
  );
}
