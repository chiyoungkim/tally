import Decimal from "decimal.js";
import { prisma } from "./prisma";
import { getHomeCurrency, getExchangeRates, toHome } from "./currency";

/** Distinct occasion tags currently in use, most recently used first. */
export async function listOccasionNames(): Promise<string[]> {
  const rows = await prisma.expense.findMany({
    where: { occasion: { not: null }, deletedAt: null },
    select: { occasion: true },
    distinct: ["occasion"],
    orderBy: { date: "desc" },
  });
  return rows.map((r) => r.occasion!).filter(Boolean);
}

export type OccasionSummary = {
  name: string;
  count: number;
  totalSpent: Decimal;
  earliestDate: Date;
  latestDate: Date;
};

/** Aggregate stats per occasion tag, most recently active first. */
export async function getOccasionSummaries(): Promise<OccasionSummary[]> {
  const [expenses, homeCurrency, rates] = await Promise.all([
    prisma.expense.findMany({ where: { occasion: { not: null }, deletedAt: null, status: "POSTED" } }),
    getHomeCurrency(),
    getExchangeRates(),
  ]);

  const byOccasion = new Map<string, { total: Decimal; count: number; min: Date; max: Date }>();

  for (const e of expenses) {
    const name = e.occasion!;
    const amt = toHome(new Decimal(e.amount.toString()), e.currency, homeCurrency, rates);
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
