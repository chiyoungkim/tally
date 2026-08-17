import { prisma } from "./prisma";
import type { Prisma } from "@prisma/client";

type EntityType = "EXPENSE" | "SETTLEMENT" | "GROUP" | "RECURRING_EXPENSE" | "PERSON";
type Action = "CREATE" | "UPDATE" | "DELETE";

export async function recordAudit(
  entityType: EntityType,
  entityId: string,
  action: Action,
  changedById: string,
  changes: Prisma.InputJsonValue,
) {
  await prisma.auditLog.create({
    data: { entityType, entityId, action, changedById, changes },
  });
}
