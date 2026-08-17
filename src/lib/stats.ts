import { startOfMonth } from "date-fns";
import Decimal from "decimal.js";
import { prisma } from "./prisma";
import { getHomeCurrency } from "./balances";

async function getExchangeRates(): Promise<Map<string, Decimal>> {
  const rates = await prisma.exchangeRate.findMany();
  return new Map(rates.map((r) => [r.currency, new Decimal(r.rateToHome.toString())]));
}

function toHome(amount: Decimal, currency: string, homeCurrency: string, rates: Map<string, Decimal>): Decimal {
  if (currency === homeCurrency) return amount;
  const rate = rates.get(currency);
  return rate ? amount.times(rate) : amount;
}

/** Total amount spent across a group's expenses (not per-person share), in home currency. */
export async function getGroupTotalSpent(groupId: string): Promise<Decimal> {
  const [expenses, homeCurrency, rates] = await Promise.all([
    prisma.expense.findMany({ where: { groupId, deletedAt: null, status: "POSTED" } }),
    getHomeCurrency(),
    getExchangeRates(),
  ]);

  return expenses.reduce(
    (sum, e) => sum.plus(toHome(new Decimal(e.amount.toString()), e.currency, homeCurrency, rates)),
    new Decimal(0),
  );
}

/** Sum of a person's own share (not the full expense amount) across expenses this month, in home currency. */
export async function getUserSpendingThisMonth(userId: string): Promise<Decimal> {
  const [splits, homeCurrency, rates] = await Promise.all([
    prisma.expenseSplit.findMany({
      where: {
        personId: userId,
        expense: { deletedAt: null, status: "POSTED", date: { gte: startOfMonth(new Date()) } },
      },
      include: { expense: true },
    }),
    getHomeCurrency(),
    getExchangeRates(),
  ]);

  return splits.reduce(
    (sum, s) => sum.plus(toHome(new Decimal(s.amount.toString()), s.expense.currency, homeCurrency, rates)),
    new Decimal(0),
  );
}
