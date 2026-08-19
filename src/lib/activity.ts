import { prisma } from "./prisma";
import { decryptExpense, decryptPayment, decryptSplit, decryptSettlement } from "./encrypted-fields";

const expenseInclude = {
  payments: { include: { person: true } },
  splits: { include: { person: true } },
  group: true,
  createdBy: true,
} as const;

const settlementInclude = {
  fromPerson: true,
  toPerson: true,
  group: true,
  createdBy: true,
} as const;

type RawExpense = Awaited<ReturnType<typeof prisma.expense.findMany<{ include: typeof expenseInclude }>>>[number];
type RawSettlement = Awaited<ReturnType<typeof prisma.settlement.findMany<{ include: typeof settlementInclude }>>>[number];

function decryptExpenseForActivity(e: RawExpense) {
  return {
    ...decryptExpense(e),
    payments: e.payments.map((p) => ({ ...decryptPayment(p, e.groupId), person: p.person })),
    splits: e.splits.map((s) => ({ ...decryptSplit(s, e.groupId), person: s.person })),
  };
}

type ExpenseWithRelations = ReturnType<typeof decryptExpenseForActivity>;
type SettlementWithRelations = ReturnType<typeof decryptSettlement<RawSettlement>>;

export type ActivityItem =
  | { type: "expense"; date: Date; expense: ExpenseWithRelations }
  | { type: "settlement"; date: Date; settlement: SettlementWithRelations };

/** Combined, date-sorted activity feed between exactly two people (any group, or no group at all). */
export async function getActivityForPair(personAId: string, personBId: string): Promise<ActivityItem[]> {
  const [expenses, settlements] = await Promise.all([
    prisma.expense.findMany({
      where: {
        deletedAt: null,
        status: "POSTED",
        AND: [
          { OR: [{ payments: { some: { personId: personAId } } }, { splits: { some: { personId: personAId } } }] },
          { OR: [{ payments: { some: { personId: personBId } } }, { splits: { some: { personId: personBId } } }] },
        ],
      },
      include: expenseInclude,
      orderBy: { date: "desc" },
    }),
    prisma.settlement.findMany({
      where: {
        deletedAt: null,
        OR: [
          { fromPersonId: personAId, toPersonId: personBId },
          { fromPersonId: personBId, toPersonId: personAId },
        ],
      },
      include: settlementInclude,
      orderBy: { date: "desc" },
    }),
  ]);

  return mergeActivity(expenses, settlements);
}

/** Combined, date-sorted activity feed for a group. */
export async function getActivityForGroup(groupId: string): Promise<ActivityItem[]> {
  const [expenses, settlements] = await Promise.all([
    prisma.expense.findMany({
      where: { deletedAt: null, status: "POSTED", groupId },
      include: expenseInclude,
      orderBy: { date: "desc" },
    }),
    prisma.settlement.findMany({
      where: { deletedAt: null, groupId },
      include: settlementInclude,
      orderBy: { date: "desc" },
    }),
  ]);

  return mergeActivity(expenses, settlements);
}

function mergeActivity(expenses: RawExpense[], settlements: RawSettlement[]): ActivityItem[] {
  const items: ActivityItem[] = [
    ...expenses.map((e) => ({ type: "expense" as const, date: e.date, expense: decryptExpenseForActivity(e) })),
    ...settlements.map((s) => ({ type: "settlement" as const, date: s.date, settlement: decryptSettlement(s) })),
  ];
  return items.sort((a, b) => b.date.getTime() - a.date.getTime());
}
