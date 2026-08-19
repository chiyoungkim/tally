import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { mapGroupForForm } from "@/lib/groups";
import { BatchAddForm } from "./batch-add-form";

export default async function BatchAddPage() {
  const user = await requireUser();

  const [people, groups] = await Promise.all([
    prisma.person.findMany({ where: { id: { not: user.id }, archivedAt: null }, orderBy: { name: "asc" } }),
    prisma.group.findMany({
      where: { members: { some: { personId: user.id } }, archivedAt: null, isDirect: false },
      include: { members: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold">Add multiple expenses</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Paste rows from Excel or Google Sheets, or type them in directly.
      </p>
      <div className="mt-6">
        <BatchAddForm people={people.map((p) => ({ id: p.id, name: p.name }))} groups={groups.map(mapGroupForForm)} />
      </div>
    </div>
  );
}
