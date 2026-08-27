import Link from "next/link";
import { format } from "date-fns";
import type { ActivityItem } from "@/lib/activity";
import { formatMoney } from "@/lib/money";
import { CATEGORY_ICONS, CATEGORY_COLORS } from "@/lib/categories";
import { cn } from "@/lib/utils";
import { HandCoins, AlertTriangle } from "lucide-react";
import { ActivityRowMenu } from "@/components/activity-row-menu";

export function ActivityFeed({
  items,
  viewerId,
  returnTo,
}: {
  items: ActivityItem[];
  viewerId: string;
  returnTo: string;
}) {
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">No activity yet.</p>;
  }

  return (
    <div className="flex flex-col divide-y" data-activity-feed>
      {items.map((item) =>
        item.type === "expense" ? (
          <ExpenseRow key={`e-${item.expense.id}`} item={item} viewerId={viewerId} returnTo={returnTo} />
        ) : (
          <SettlementRow key={`s-${item.settlement.id}`} item={item} viewerId={viewerId} returnTo={returnTo} />
        ),
      )}
    </div>
  );
}

function ExpenseRow({
  item,
  viewerId,
  returnTo,
}: {
  item: Extract<ActivityItem, { type: "expense" }>;
  viewerId: string;
  returnTo: string;
}) {
  const { expense } = item;
  const Icon = CATEGORY_ICONS[expense.category];
  const viewerSplit = expense.splits.find((s) => s.personId === viewerId);
  const viewerPaid = expense.payments
    .filter((p) => p.personId === viewerId)
    .reduce((sum, p) => sum + Number(p.amount), 0);
  const viewerOwedShare = viewerSplit ? Number(viewerSplit.amount) : 0;
  const viewerNet = viewerPaid - viewerOwedShare;

  return (
    <div className="flex items-center gap-1 py-3" data-search-text={expense.description.toLowerCase()}>
      <Link
        href={`/expenses/${expense.id}`}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-md transition-colors hover:bg-muted/50"
      >
        <div className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", CATEGORY_COLORS[expense.category])}>
          <Icon className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{expense.description}</div>
          <div className="text-xs text-muted-foreground">
            {format(expense.date, "MMM d, yyyy")}
            {!expense.group.isDirect ? ` · ${expense.group.name}` : ""}
          </div>
        </div>
        <div className="text-right text-sm">
          {expense.pendingReceiptScan ? (
            <div className="text-muted-foreground italic">Processing…</div>
          ) : expense.receiptScanFailed ? (
            <div className="flex items-center gap-1 text-amber-600">
              <AlertTriangle className="size-3.5" />
              Scan failed
            </div>
          ) : (
            <>
              <div className="text-muted-foreground">{formatMoney(expense.amount.toString(), expense.currency)}</div>
              {viewerNet !== 0 && (
                <div className={viewerNet > 0 ? "text-emerald-600" : "text-red-600"}>
                  {viewerNet > 0 ? "+" : ""}
                  {formatMoney(viewerNet, expense.currency)}
                </div>
              )}
            </>
          )}
        </div>
      </Link>
      <ActivityRowMenu type="expense" id={expense.id} returnTo={returnTo} />
    </div>
  );
}

function SettlementRow({
  item,
  viewerId,
  returnTo,
}: {
  item: Extract<ActivityItem, { type: "settlement" }>;
  viewerId: string;
  returnTo: string;
}) {
  const { settlement } = item;
  const viewerPaid = settlement.fromPersonId === viewerId;
  const viewerReceived = settlement.toPersonId === viewerId;

  const searchText = `${settlement.fromPerson.name} ${settlement.toPerson.name}`.toLowerCase();

  return (
    <div className="flex items-center gap-1 py-3" data-search-text={searchText}>
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent">
          <HandCoins className="size-4 text-accent-foreground" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">
            {settlement.fromPerson.name} paid {settlement.toPerson.name}
          </div>
          <div className="text-xs text-muted-foreground">
            {format(settlement.date, "MMM d, yyyy")} · {settlement.method.toLowerCase().replace("_", " ")}
          </div>
        </div>
        <div className="text-right text-sm">
          <div className={viewerReceived ? "text-emerald-600" : viewerPaid ? "text-red-600" : "text-muted-foreground"}>
            {formatMoney(settlement.amount.toString(), settlement.currency)}
          </div>
        </div>
      </div>
      <ActivityRowMenu type="settlement" id={settlement.id} returnTo={returnTo} />
    </div>
  );
}
