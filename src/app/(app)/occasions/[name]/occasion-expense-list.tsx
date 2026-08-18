"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { toast } from "sonner";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatMoney } from "@/lib/money";
import { removeFromOccasionAction } from "../../expenses/actions";

type Item = {
  id: string;
  description: string;
  amount: string;
  currency: string;
  date: string;
  groupName: string | null;
  payerNames: string[];
};

export function OccasionExpenseList({ items }: { items: Item[] }) {
  const router = useRouter();
  const [busyId, startTransition] = useTransition();

  return (
    <div className="flex flex-col gap-2">
      {items.map((e) => (
        <Card key={e.id}>
          <CardContent className="flex items-center justify-between gap-2 py-3">
            <Link href={`/expenses/${e.id}`} className="flex-1 min-w-0">
              <div className="truncate font-medium">{e.description}</div>
              <div className="truncate text-xs text-muted-foreground">
                {format(new Date(e.date), "MMM d, yyyy")}
                {e.groupName ? ` · ${e.groupName}` : " · Direct"}
                {e.payerNames.length > 0 ? ` · paid by ${e.payerNames.join(", ")}` : ""}
              </div>
            </Link>
            <div className="text-sm font-medium">{formatMoney(e.amount, e.currency)}</div>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              title="Remove from occasion"
              disabled={busyId}
              onClick={() => {
                startTransition(async () => {
                  await removeFromOccasionAction(e.id);
                  toast.success("Removed from occasion");
                  router.refresh();
                });
              }}
            >
              <X className="size-4" />
            </Button>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
