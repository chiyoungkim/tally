"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { recordAudit } from "@/lib/audit";

const createGroupSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  memberIds: z.array(z.string()).min(1, "Pick at least one other member"),
});

export async function createGroupAction(
  _prevState: string | undefined,
  formData: FormData,
): Promise<string | undefined> {
  const user = await requireUser();

  const parsed = createGroupSchema.safeParse({
    name: formData.get("name"),
    memberIds: formData.getAll("memberIds"),
  });

  if (!parsed.success) {
    return parsed.error.issues[0]?.message ?? "Invalid input";
  }

  const { name, memberIds } = parsed.data;
  const allMemberIds = Array.from(new Set([user.id, ...memberIds]));

  const group = await prisma.group.create({
    data: {
      name,
      members: { create: allMemberIds.map((personId) => ({ personId })) },
    },
  });

  await recordAudit("GROUP", group.id, "CREATE", user.id, { name, memberIds: allMemberIds });
  revalidatePath("/groups");
}

export async function setGroupArchivedAction(groupId: string, archived: boolean): Promise<void> {
  const user = await requireUser();

  const membership = await prisma.groupMember.findUnique({
    where: { groupId_personId: { groupId, personId: user.id } },
  });
  if (!membership) return;

  await prisma.group.update({
    where: { id: groupId },
    data: { archivedAt: archived ? new Date() : null },
  });

  await recordAudit("GROUP", groupId, "UPDATE", user.id, { archived });

  revalidatePath("/groups");
  revalidatePath(`/groups/${groupId}`);
}
