import type { PrismaClient } from "@prisma/client";
import { createHash } from "node:crypto";

export const APP = "https://tally.test";
export const REDIRECT = "https://claude.ai/api/mcp/auth_callback";
export const verifier = "v".repeat(60);
export const challenge = createHash("sha256").update(verifier).digest("base64url");

export function mcpEnv() {
  process.env.APP_URL = APP;
  process.env.ENCRYPTION_MASTER_KEY = Buffer.alloc(32, 7).toString("base64");
  delete process.env.GAME_PALACE_LINK_SECRET;
  delete process.env.GAME_PALACE_BASE_URL;
}

/** Empties every table the connector tests touch, children first. */
export async function wipe(db: PrismaClient) {
  await db.mcpAuditLog.deleteMany();
  await db.oauthToken.deleteMany();
  await db.oauthCode.deleteMany();
  await db.oauthClient.deleteMany();
  await db.auditLog.deleteMany();
  await db.recurringExpense.deleteMany();
  await db.expense.deleteMany();
  await db.settlement.deleteMany();
  await db.group.deleteMany();
  await db.exchangeRate.deleteMany();
  await db.settings.deleteMany();
  await db.account.deleteMany();
  await db.person.deleteMany();
}
