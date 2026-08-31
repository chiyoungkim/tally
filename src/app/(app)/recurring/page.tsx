import Link from "next/link";
import { format } from "date-fns";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { getViewerGroupIds } from "@/lib/group-access";
import { decryptExpense, decryptRecurring } from "@/lib/encrypted-fields";
import { getHomeCurrency } from "@/lib/balances";
import { formatMoney } from "@/lib/money";
import { CATEGORY_ICONS, CATEGORY_LABELS, CATEGORY_COLORS } from "@/lib/categories";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/empty-state";
import { cn } from "@/lib/utils";
import { Repeat } from "lucide-react";
import { RecurringExpenseDialog, type RecurringTemplateInitial } from "./recurring-expense-dialog";
import { RecurringRowActions } from "./recurring-row-actions";
import { RunJobNowButton } from "./run-job-now-button";
import type { SplitTemplate } from "@/lib/recurring";

export default async function RecurringPage() {
  const user = await requireUser();
  const viewerGroupIds = await getViewerGroupIds(user.id);

  const [templates, drafts, people, groups, homeCurrency] = await Promise.all([
    prisma.recurringExpense.findMany({
      where: { groupId: { in: viewerGroupIds } },
      include: { payer: true, group: true },
      orderBy: { nextOccurrence: "asc" },
    }),
    prisma.expense.findMany({
      where: {
        status: "DRAFT",
        recurringExpenseId: { not: null },
        deletedAt: null,
        groupId: { in: viewerGroupIds },
      },
      include: { group: true },
      orderBy: { date: "asc" },
    }),
    prisma.person.findMany({ where: { id: { not: user.id }, archivedAt: null }, orderBy: { name: "asc" } }),
    prisma.group.findMany({
      where: { members: { some: { personId: user.id } }, archivedAt: null, isDirect: false },
      include: { members: true },
      orderBy: { createdAt: "desc" },
    }),
    getHomeCurrency(),
  ]);

  const peopleProp = people.map((p) => ({ id: p.id, name: p.name }));
  const groupsProp = groups.map((g) => ({ id: g.id, name: g.name, memberIds: g.members.map((m) => m.personId) }));
  const draftsView = drafts.map((d) => ({ ...decryptExpense(d), group: d.group }));
  const templatesView = templates.map((t) => ({ ...decryptRecurring(t), group: t.group, payer: t.payer }));

  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Recurring expenses</h1>
        <div className="flex gap-2">
          <RunJobNowButton />
          <RecurringExpenseDialog
            people={peopleProp}
            groups={groupsProp}
            currentUserId={user.id}
            homeCurrency={homeCurrency}
          />
        </div>
      </div>

      {draftsView.length > 0 && (
        <div className="mt-6">
          <h2 className="mb-2 text-sm font-medium text-muted-foreground">
            Pending &mdash; review before they post
          </h2>
          <div className="flex flex-col gap-2">
            {draftsView.map((d) => (
              <Link key={d.id} href={`/expenses/${d.id}/edit`}>
                <Card className="border-dashed transition-colors hover:bg-muted/50">
                  <CardContent className="flex items-center justify-between py-3">
                    <div>
                      <div className="font-medium">{d.description}</div>
                      <div className="text-xs text-muted-foreground">
                        Posts {format(d.date, "MMM d, yyyy")}
                        {!d.group.isDirect ? ` · ${d.group.name}` : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium">{formatMoney(d.amount, d.currency)}</span>
                      <Badge variant="secondary">Draft</Badge>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="mt-6 flex flex-col gap-2">
        {templatesView.length === 0 && (
          <EmptyState
            icon={Repeat}
            title="No recurring expenses yet"
            description="Set up rent or subscriptions to auto-create on schedule."
          />
        )}
        {templatesView.map((t) => {
          const Icon = CATEGORY_ICONS[t.category];
          const rawSplit = t.splitTemplate as unknown as SplitTemplate;
          const isGroupMode = rawSplit.splitType === "EQUAL" && rawSplit.participantMode === "GROUP";
          const liveMemberIds = groupsProp.find((g) => g.id === t.groupId)?.memberIds ?? [];
          const template: RecurringTemplateInitial = {
            templateId: t.id,
            description: t.description,
            amount: t.amount.toString(),
            category: t.category,
            groupId: t.group.isDirect ? null : t.groupId,
            payerId: t.payerId,
            participantMode: isGroupMode ? "GROUP" : "FIXED",
            participantIds: isGroupMode ? liveMemberIds : rawSplit.participantIds,
            splitType: rawSplit.splitType,
            exactAmounts: rawSplit.splitType === "EXACT" ? (rawSplit.values ?? {}) : {},
            percentages: rawSplit.splitType === "PERCENTAGE" ? (rawSplit.values ?? {}) : {},
            shares: rawSplit.splitType === "SHARES" ? (rawSplit.values ?? {}) : {},
            items: rawSplit.splitType === "ITEMIZED" ? (rawSplit.items ?? []) : [],
            taxAmount: rawSplit.splitType === "ITEMIZED" ? (rawSplit.taxAmount ?? "") : "",
            tipAmount: rawSplit.splitType === "ITEMIZED" ? (rawSplit.tipAmount ?? "") : "",
            interval: t.interval,
            nextOccurrence: t.nextOccurrence.toISOString().slice(0, 10),
            leadDays: String(t.leadDays),
          };

          return (
            <Card key={t.id}>
              <CardContent className="flex items-center justify-between py-3">
                <div className="flex items-center gap-3">
                  <div className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", CATEGORY_COLORS[t.category])}>
                    <Icon className="size-4" />
                  </div>
                  <div>
                    <div className="font-medium">{t.description}</div>
                    <div className="text-xs text-muted-foreground">
                      {CATEGORY_LABELS[t.category]} · {t.interval.toLowerCase()} · next{" "}
                      {format(t.nextOccurrence, "MMM d, yyyy")}
                      {!t.group.isDirect ? ` · ${t.group.name}` : ""}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <div className="text-right text-sm font-medium">{formatMoney(t.amount.toString(), t.currency)}</div>
                  {!t.active && <Badge variant="secondary">Paused</Badge>}
                  <RecurringRowActions
                    active={t.active}
                    template={template}
                    people={peopleProp}
                    groups={groupsProp}
                    currentUserId={user.id}
                    homeCurrency={homeCurrency}
                  />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
