import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { mapGroupForForm } from "@/lib/groups";
import { QuickAddForm } from "./quick-add-form";

export default async function AddExpensePage({
  searchParams,
}: {
  searchParams: Promise<{ with?: string; group?: string }>;
}) {
  const user = await requireUser();
  const { with: withId, group: groupId } = await searchParams;

  const [people, groups] = await Promise.all([
    prisma.person.findMany({ where: { id: { not: user.id } }, orderBy: { name: "asc" } }),
    prisma.group.findMany({
      where: { members: { some: { personId: user.id } }, archivedAt: null, isDirect: false },
      include: { members: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  let initialTarget = null;
  if (withId) {
    const person = people.find((p) => p.id === withId);
    if (person) initialTarget = { type: "person" as const, id: person.id, name: person.name };
  } else if (groupId) {
    const group = groups.find((g) => g.id === groupId);
    if (group) initialTarget = { type: "group" as const, id: group.id, name: group.name };
  }

  const pickablePeople = people.filter((p) => !p.archivedAt || p.id === withId);

  return (
    <QuickAddForm
      currentUserId={user.id}
      people={pickablePeople.map((p) => ({ id: p.id, name: p.name }))}
      groups={groups.map(mapGroupForForm)}
      initialTarget={initialTarget}
      blobConfigured={Boolean(process.env.BLOB_READ_WRITE_TOKEN)}
      scanConfigured={Boolean(process.env.ANTHROPIC_API_KEY)}
    />
  );
}
