import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";

export async function isGroupMember(groupId: string, personId: string): Promise<boolean> {
  const membership = await prisma.groupMember.findUnique({
    where: { groupId_personId: { groupId, personId } },
  });
  return Boolean(membership);
}

/** For pages: 404s (rather than a generic error) so a non-member can't distinguish "not a member" from "doesn't exist". */
export async function requireGroupMember(groupId: string) {
  const user = await requireUser();
  if (!(await isGroupMember(groupId, user.id))) notFound();
  return user;
}

export async function getViewerGroupIds(personId: string): Promise<string[]> {
  const memberships = await prisma.groupMember.findMany({
    where: { personId },
    select: { groupId: true },
  });
  return memberships.map((m) => m.groupId);
}

function directKeyFor(personAId: string, personBId: string): string {
  return [personAId, personBId].sort().join(":");
}

/** Looks up (or creates) the implicit, UI-hidden group backing a direct tab between two people. Race-safe via upsert. */
export async function getOrCreateDirectGroup(personAId: string, personBId: string): Promise<string> {
  if (personAId === personBId) throw new Error("Cannot create a direct group with yourself");
  const directKey = directKeyFor(personAId, personBId);

  const existing = await prisma.group.findUnique({ where: { directKey } });
  if (existing) return existing.id;

  const [personA, personB] = await Promise.all([
    prisma.person.findUniqueOrThrow({ where: { id: personAId } }),
    prisma.person.findUniqueOrThrow({ where: { id: personBId } }),
  ]);

  const group = await prisma.group.upsert({
    where: { directKey },
    update: {},
    create: {
      name: `${personA.name} & ${personB.name}`,
      isDirect: true,
      directKey,
      members: { create: [{ personId: personAId }, { personId: personBId }] },
    },
  });
  return group.id;
}
