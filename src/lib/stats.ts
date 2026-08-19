import { startOfMonth } from "date-fns";
import Decimal from "decimal.js";
import { prisma } from "./prisma";
import { getHomeCurrency, getExchangeRates, toHome } from "./currency";
import { decryptExpense, decryptSplit } from "./encrypted-fields";

/** Total amount spent across a group's expenses (not per-person share), in home currency. */
export async function getGroupTotalSpent(groupId: string): Promise<Decimal> {
  const [expenses, homeCurrency, rates] = await Promise.all([
    prisma.expense.findMany({ where: { groupId, deletedAt: null, status: "POSTED" } }),
    getHomeCurrency(),
    getExchangeRates(),
  ]);

  return expenses.reduce(
    (sum, e) => sum.plus(toHome(new Decimal(decryptExpense(e).amount), e.currency, homeCurrency, rates)),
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
    (sum, s) =>
      sum.plus(toHome(new Decimal(decryptSplit(s, s.expense.groupId).amount), s.expense.currency, homeCurrency, rates)),
    new Decimal(0),
  );
}
