"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { revokeFamily } from "@/lib/mcp/oauth";

/** Disconnects one connected app (a whole token family). Only the person's own connections can be revoked. */
export async function revokeConnectionAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const familyId = formData.get("familyId");
  if (typeof familyId !== "string" || !familyId) return;
  await revokeFamily(familyId, user.id);
  revalidatePath("/account");
}
