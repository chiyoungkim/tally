import { prisma } from "./prisma";
import { encryptAuditChanges } from "./encrypted-fields";
import type { Prisma } from "@prisma/client";

type EntityType = "EXPENSE" | "SETTLEMENT" | "GROUP" | "RECURRING_EXPENSE" | "PERSON";
type Action = "CREATE" | "UPDATE" | "DELETE";

/**
 * `groupId` is required for EXPENSE/SETTLEMENT/RECURRING_EXPENSE entries so `changes` (which can
 * contain plaintext amounts/descriptions) gets encrypted at rest like the entities it describes.
 * GROUP entries use `entityId` as the groupId automatically. PERSON entries have no group and
 * stay plaintext -- they only ever contain names/flags, not financial data.
 */
export async function recordAudit(
  entityType: EntityType,
  entityId: string,
  action: Action,
  changedById: string,
  changes: Prisma.InputJsonValue,
  groupId?: string,
) {
  const resolvedGroupId = groupId ?? (entityType === "GROUP" ? entityId : undefined);
  await prisma.auditLog.create({
    data: {
      entityType,
      entityId,
      action,
      changedById,
      changes: resolvedGroupId ? undefined : changes,
      ...(resolvedGroupId ? encryptAuditChanges(resolvedGroupId, changes) : {}),
    },
  });
}
