import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { getViewerGroupIds } from "@/lib/group-access";
import { decryptExpense, decryptPayment, decryptSplit } from "@/lib/encrypted-fields";

function csvField(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const from = searchParams.get("from");
  const to = searchParams.get("to");

  const dateFilter: { gte?: Date; lte?: Date } = {};
  if (from) dateFilter.gte = new Date(from);
  if (to) {
    const end = new Date(to);
    end.setHours(23, 59, 59, 999);
    dateFilter.lte = end;
  }

  const viewerGroupIds = await getViewerGroupIds(session.user.id);

  const expenses = await prisma.expense.findMany({
    where: {
      deletedAt: null,
      status: "POSTED",
      groupId: { in: viewerGroupIds },
      ...(from || to ? { date: dateFilter } : {}),
    },
    include: {
      group: true,
      payments: { include: { person: true } },
      splits: { include: { person: true } },
    },
    orderBy: { date: "asc" },
  });

  const header = [
    "Date",
    "Description",
    "Category",
    "Amount",
    "Currency",
    "Group",
    "Occasion",
    "Paid By",
    "Split",
  ];

  const rows = expenses.map((e) => {
    const decrypted = decryptExpense(e);
    const paidBy = e.payments
      .map((p) => `${p.person.name} (${decryptPayment(p, e.groupId).amount})`)
      .join("; ");
    const split = e.splits.map((s) => `${s.person.name}: ${decryptSplit(s, e.groupId).amount}`).join("; ");
    return [
      e.date.toISOString().slice(0, 10),
      decrypted.description,
      e.category,
      decrypted.amount,
      e.currency,
      e.group.isDirect ? "Direct" : e.group.name,
      decrypted.occasion ?? "",
      paidBy,
      split,
    ];
  });

  const csv = [header, ...rows].map((row) => row.map(csvField).join(",")).join("\n");

  const filename = `tally-expenses-${from ?? "all"}-to-${to ?? "all"}.csv`;

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
