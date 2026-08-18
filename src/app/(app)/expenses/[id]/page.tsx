import { notFound } from "next/navigation";
import Link from "next/link";
import { format } from "date-fns";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { formatMoney } from "@/lib/money";
import { CATEGORY_ICONS, CATEGORY_LABELS, CATEGORY_COLORS } from "@/lib/categories";
import { deleteExpenseAction } from "../actions";
import { Button } from "@/components/ui/button";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { cn } from "@/lib/utils";
import { Pencil, Trash2 } from "lucide-react";

export default async function ExpenseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireUser();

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

  const Icon = CATEGORY_ICONS[expense.category];

  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <div className={cn("flex size-10 items-center justify-center rounded-full", CATEGORY_COLORS[expense.category])}>
            <Icon className="size-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold">{expense.description}</h1>
            <p className="text-sm text-muted-foreground">
              {format(expense.date, "MMM d, yyyy")} · {CATEGORY_LABELS[expense.category]}
              {expense.group && (
                <>
                  {" · "}
                  <Link href={`/groups/${expense.group.id}`} className="underline">
                    {expense.group.name}
                  </Link>
                </>
              )}
            </p>
          </div>
        </div>
        <div className="flex gap-1">
          <Button
            render={<Link href={`/expenses/${expense.id}/edit`} />}
            nativeButton={false}
            size="icon-sm"
            variant="ghost"
          >
            <Pencil className="size-4" />
          </Button>
          <form
            action={deleteExpenseAction.bind(
              null,
              expense.id,
              expense.groupId ? `/groups/${expense.groupId}` : "/",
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

      <p className="mt-4 text-3xl font-semibold">{formatMoney(expense.amount.toString(), expense.currency)}</p>

      <div className="mt-6 grid grid-cols-2 gap-6">
        <div>
          <h2 className="mb-2 text-sm font-medium text-muted-foreground">Paid by</h2>
          <div className="flex flex-col gap-1 text-sm">
            {expense.payments.map((p) => (
              <div key={p.id} className="flex justify-between">
                <span>{p.person.name}</span>
                <span>{formatMoney(p.amount.toString(), expense.currency)}</span>
              </div>
            ))}
          </div>
        </div>
        <div>
          <h2 className="mb-2 text-sm font-medium text-muted-foreground">Split</h2>
          <div className="flex flex-col gap-1 text-sm">
            {expense.splits.map((s) => (
              <div key={s.id} className="flex justify-between">
                <span>{s.person.name}</span>
                <span>{formatMoney(s.amount.toString(), expense.currency)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {expense.items.length > 0 && (
        <div className="mt-6">
          <h2 className="mb-2 text-sm font-medium text-muted-foreground">Items</h2>
          <div className="flex flex-col gap-1 text-sm">
            {expense.items.map((item) => (
              <div key={item.id} className="flex justify-between">
                <span>
                  {item.description}{" "}
                  <span className="text-xs text-muted-foreground">
                    ({item.assignments.map((a) => a.person.name).join(", ")})
                  </span>
                </span>
                <span>{formatMoney(item.amount.toString(), expense.currency)}</span>
              </div>
            ))}
            {expense.taxAmount && (
              <div className="flex justify-between text-muted-foreground">
                <span>Tax</span>
                <span>{formatMoney(expense.taxAmount.toString(), expense.currency)}</span>
              </div>
            )}
            {expense.tipAmount && (
              <div className="flex justify-between text-muted-foreground">
                <span>Tip</span>
                <span>{formatMoney(expense.tipAmount.toString(), expense.currency)}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {expense.receiptUrl && (
        <div className="mt-6">
          <h2 className="mb-2 text-sm font-medium text-muted-foreground">Receipt</h2>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={expense.receiptUrl} alt="Receipt" className="max-w-sm rounded-md border" />
        </div>
      )}

      {expense.notes && (
        <div className="mt-6">
          <h2 className="mb-2 text-sm font-medium text-muted-foreground">Notes</h2>
          <p className="text-sm">{expense.notes}</p>
        </div>
      )}

      <div className="mt-8 border-t pt-4">
        <p className="text-xs text-muted-foreground">
          Added by {expense.createdBy.name} on {format(expense.createdAt, "MMM d, yyyy")}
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
