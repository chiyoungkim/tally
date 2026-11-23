import { notFound } from "next/navigation";
import Link from "next/link";
import { format } from "date-fns";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { isGroupMember } from "@/lib/group-access";
import { decryptExpense, decryptPayment, decryptSplit, decryptItem } from "@/lib/encrypted-fields";
import { formatMoney } from "@/lib/money";
import { CATEGORY_ICONS, CATEGORY_LABELS, CATEGORY_COLORS } from "@/lib/categories";
import { deleteExpenseAction } from "../actions";
import { Button } from "@/components/ui/button";
import { GameSourceLink } from "@/components/game-source-link";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { ReceiptManager } from "./receipt-manager";
import { cn } from "@/lib/utils";
import { AlertTriangle, Pencil, Trash2 } from "lucide-react";

export default async function ExpenseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();

  const [expense, auditLog] = await Promise.all([
    prisma.expense.findUnique({
      where: { id },
      include: {
        payments: { include: { person: true } },
        splits: { include: { person: true } },
        items: { include: { assignments: { include: { person: true } } } },
        group: true,
        createdBy: true,
      },
    }),
    prisma.auditLog.findMany({
      where: { entityType: "EXPENSE", entityId: id },
      include: { changedBy: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  if (!expense || expense.deletedAt) notFound();
  if (!(await isGroupMember(expense.groupId, user.id))) notFound();

  const decrypted = decryptExpense(expense);
  const expenseView = {
    ...decrypted,
    payments: expense.payments.map((p) => ({ ...decryptPayment(p, expense.groupId), person: p.person })),
    splits: expense.splits.map((s) => ({ ...decryptSplit(s, expense.groupId), person: s.person })),
    items: expense.items.map((item) => ({ ...decryptItem(item, expense.groupId), assignments: item.assignments })),
  };

  const Icon = CATEGORY_ICONS[expenseView.category];
  const canAutoApplyScan =
    expenseView.splitType !== "EXACT" && expenseView.splitType !== "ITEMIZED" && expenseView.payments.length === 1;

  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <div className={cn("flex size-10 items-center justify-center rounded-full", CATEGORY_COLORS[expenseView.category])}>
            <Icon className="size-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold">{expenseView.description}</h1>
            <p className="text-sm text-muted-foreground">
              {format(expenseView.date, "MMM d, yyyy")} · {CATEGORY_LABELS[expenseView.category]}
              {expenseView.group && (
                <>
                  {" · "}
                  <Link href={`/groups/${expenseView.group.id}`} className="underline">
                    {expenseView.group.name}
                  </Link>
                </>
              )}
            </p>
          </div>
        </div>
        <div className="flex gap-1">
          <Button
            render={<Link href={`/expenses/${expenseView.id}/edit`} />}
            nativeButton={false}
            size="icon-sm"
            variant="ghost"
          >
            <Pencil className="size-4" />
          </Button>
          <form
            action={deleteExpenseAction.bind(
              null,
              expenseView.id,
              expenseView.group.isDirect ? "/" : `/groups/${expenseView.groupId}`,
            )}
          >
            <ConfirmSubmitButton
              size="icon-sm"
              variant="ghost"
              confirmMessage="Delete this expense? This can't be undone."
            >
              <Trash2 className="size-4" />
            </ConfirmSubmitButton>
          </form>
        </div>
      </div>
      <GameSourceLink source={expense.gameSource} label={expenseView.occasion} className="mt-2" />

      {expenseView.pendingReceiptScan ? (
        <p className="mt-4 text-3xl font-semibold text-muted-foreground italic">Processing…</p>
      ) : expenseView.receiptScanFailed ? (
        <p className="mt-4 flex items-center gap-2 text-3xl font-semibold text-amber-600">
          <AlertTriangle className="size-6" />
          Scan failed
        </p>
      ) : (
        <p className="mt-4 text-3xl font-semibold">{formatMoney(expenseView.amount.toString(), expenseView.currency)}</p>
      )}

      {expenseView.pendingReceiptScan ? (
        <p className="mt-6 text-sm text-muted-foreground">Still reading your receipt…</p>
      ) : expenseView.receiptScanFailed ? null : (
        <div className="mt-6 grid grid-cols-2 gap-6">
          <div>
            <h2 className="mb-2 text-sm font-medium text-muted-foreground">Paid by</h2>
            <div className="flex flex-col gap-1 text-sm">
              {expenseView.payments.map((p) => (
                <div key={p.id} className="flex justify-between">
                  <span>{p.person.name}</span>
                  <span>{formatMoney(p.amount.toString(), expenseView.currency)}</span>
                </div>
              ))}
            </div>
          </div>
          <div>
            <h2 className="mb-2 text-sm font-medium text-muted-foreground">Split</h2>
            <div className="flex flex-col gap-1 text-sm">
              {expenseView.splits.map((s) => (
                <div key={s.id} className="flex justify-between">
                  <span>{s.person.name}</span>
                  <span>{formatMoney(s.amount.toString(), expenseView.currency)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {expenseView.items.length > 0 && (
        <div className="mt-6">
          <h2 className="mb-2 text-sm font-medium text-muted-foreground">Items</h2>
          <div className="flex flex-col gap-1 text-sm">
            {expenseView.items.map((item) => (
              <div key={item.id} className="flex justify-between">
                <span>
                  {item.description}{" "}
                  <span className="text-xs text-muted-foreground">
                    ({item.assignments.map((a) => a.person.name).join(", ")})
                  </span>
                </span>
                <span>{formatMoney(item.amount.toString(), expenseView.currency)}</span>
              </div>
            ))}
            {expenseView.taxAmount && (
              <div className="flex justify-between text-muted-foreground">
                <span>Tax</span>
                <span>{formatMoney(expenseView.taxAmount.toString(), expenseView.currency)}</span>
              </div>
            )}
            {expenseView.tipAmount && (
              <div className="flex justify-between text-muted-foreground">
                <span>Tip</span>
                <span>{formatMoney(expenseView.tipAmount.toString(), expenseView.currency)}</span>
              </div>
            )}
          </div>
        </div>
      )}

      <ReceiptManager
        expenseId={expenseView.id}
        receiptUrl={expenseView.receiptUrl}
        pendingReceiptScan={expenseView.pendingReceiptScan}
        receiptScanFailed={expenseView.receiptScanFailed}
        canAutoApplyScan={canAutoApplyScan}
        blobConfigured={Boolean(process.env.BLOB_READ_WRITE_TOKEN)}
        scanConfigured={Boolean(process.env.ANTHROPIC_API_KEY)}
        editHref={`/expenses/${expenseView.id}/edit`}
      />

      {expenseView.notes && (
        <div className="mt-6">
          <h2 className="mb-2 text-sm font-medium text-muted-foreground">Notes</h2>
          <p className="text-sm">{expenseView.notes}</p>
        </div>
      )}

      <div className="mt-8 border-t pt-4">
        <p className="text-xs text-muted-foreground">
          Added by {expenseView.createdBy.name} on {format(expenseView.createdAt, "MMM d, yyyy")}
        </p>
        {auditLog.length > 0 && (
          <div className="mt-2 flex flex-col gap-1">
            {auditLog.map((entry) => (
              <p key={entry.id} className="text-xs text-muted-foreground">
                {entry.action === "CREATE" ? "Created" : entry.action === "UPDATE" ? "Edited" : "Deleted"} by{" "}
                {entry.changedBy.name} on {format(entry.createdAt, "MMM d, yyyy 'at' h:mm a")}
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
