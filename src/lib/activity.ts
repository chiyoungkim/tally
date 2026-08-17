import { prisma } from "./prisma";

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

type ExpenseWithRelations = Awaited<ReturnType<typeof prisma.expense.findMany<{ include: typeof expenseInclude }>>>[number];
type SettlementWithRelations = Awaited<ReturnType<typeof prisma.settlement.findMany<{ include: typeof settlementInclude }>>>[number];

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

function mergeActivity(expenses: ExpenseWithRelations[], settlements: SettlementWithRelations[]): ActivityItem[] {
  const items: ActivityItem[] = [
    ...expenses.map((expense) => ({ type: "expense" as const, date: expense.date, expense })),
    ...settlements.map((settlement) => ({ type: "settlement" as const, date: settlement.date, settlement })),
  ];
  return items.sort((a, b) => b.date.getTime() - a.date.getTime());
}
