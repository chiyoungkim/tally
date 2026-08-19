import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { getHomeCurrency } from "@/lib/balances";
import { mapGroupForForm } from "@/lib/groups";
import { listOccasionNames } from "@/lib/occasions";
import { getViewerGroupIds } from "@/lib/group-access";
import { NewExpenseClient } from "./new-expense-client";

export default async function NewExpensePage({
  searchParams,
}: {
  searchParams: Promise<{ group?: string; person?: string }>;
}) {
  const user = await requireUser();
  const { group: initialGroupId, person: initialPersonId } = await searchParams;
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

  const pickablePeople = people.filter((p) => !p.archivedAt || p.id === initialPersonId);

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-semibold">Add expense</h1>
      <div className="mt-6">
        <NewExpenseClient
          people={pickablePeople.map((p) => ({ id: p.id, name: p.name }))}
          groups={groups.map(mapGroupForForm)}
          currentUserId={user.id}
          homeCurrency={homeCurrency}
          blobConfigured={Boolean(process.env.BLOB_READ_WRITE_TOKEN)}
          scanConfigured={Boolean(process.env.ANTHROPIC_API_KEY)}
          initialGroupId={initialGroupId}
          initialPersonId={initialPersonId}
          occasionSuggestions={occasionSuggestions}
        />
      </div>
    </div>
  );
}
