import Decimal from "decimal.js";
import { prisma } from "./prisma";
import { getHomeCurrency, getExchangeRates, toHome } from "./currency";
import { decryptField } from "./crypto";

/**
 * Distinct occasion tags currently in use within the viewer's groups, most recently used first.
 * Occasion is encrypted with a random IV (like every other field), so identical tags produce
 * different ciphertext -- DB-level `distinct` can't dedupe them. Fetch and dedupe after decrypting.
 */
export async function listOccasionNames(viewerGroupIds: string[]): Promise<string[]> {
  if (viewerGroupIds.length === 0) return [];
  const rows = await prisma.expense.findMany({
    where: { occasionEnc: { not: null }, deletedAt: null, groupId: { in: viewerGroupIds } },
    select: { occasionEnc: true, groupId: true },
    orderBy: { date: "desc" },
  });
  const seen = new Set<string>();
  const names: string[] = [];
  for (const r of rows) {
    const name = r.occasionEnc ? decryptField(r.occasionEnc, r.groupId) : null;
    if (name && !seen.has(name)) {
      seen.add(name);
      names.push(name);
    }
  }
  return names;
}

export type OccasionSummary = {
  name: string;
  count: number;
  totalSpent: Decimal;
  earliestDate: Date;
  latestDate: Date;
};

/** Aggregate stats per occasion tag within the viewer's groups, most recently active first. */
export async function getOccasionSummaries(viewerGroupIds: string[]): Promise<OccasionSummary[]> {
  if (viewerGroupIds.length === 0) return [];
  const [expenses, homeCurrency, rates] = await Promise.all([
    prisma.expense.findMany({
      where: { occasionEnc: { not: null }, deletedAt: null, status: "POSTED", groupId: { in: viewerGroupIds } },
    }),
    getHomeCurrency(),
    getExchangeRates(),
  ]);

  const byOccasion = new Map<string, { total: Decimal; count: number; min: Date; max: Date }>();

  for (const e of expenses) {
    const name = decryptField(e.occasionEnc!, e.groupId);
    const amount = decryptField(e.amountEnc, e.groupId);
    const amt = toHome(new Decimal(amount), e.currency, homeCurrency, rates);
    const existing = byOccasion.get(name);
    if (existing) {
      existing.total = existing.total.plus(amt);
      existing.count += 1;
      if (e.date < existing.min) existing.min = e.date;
      if (e.date > existing.max) existing.max = e.date;
    } else {
      byOccasion.set(name, { total: amt, count: 1, min: e.date, max: e.date });
    }
  }

  return Array.from(byOccasion.entries())
    .map(([name, v]) => ({ name, count: v.count, totalSpent: v.total, earliestDate: v.min, latestDate: v.max }))
    .sort((a, b) => b.latestDate.getTime() - a.latestDate.getTime());
}
