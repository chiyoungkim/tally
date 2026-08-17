"use client";

import { useActionState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { Trash2, Plus } from "lucide-react";
import { upsertExchangeRateAction, deleteExchangeRateAction } from "./actions";

type Rate = { currency: string; rateToHome: string };

export function ExchangeRatesTable({ rates, homeCurrency }: { rates: Rate[]; homeCurrency: string }) {
  const router = useRouter();
  const [error, formAction, pending] = useActionState(async (_: string | undefined, fd: FormData) => {
    const result = await upsertExchangeRateAction(_, fd);
    if (!result) {
      const form = document.getElementById("add-rate-form") as HTMLFormElement | null;
      form?.reset();
    }
    return result;
  }, undefined);
  const [deleting, startDelete] = useTransition();

  return (
    <div className="flex flex-col gap-3">
      {rates.length > 0 && (
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Currency</TableHead>
                <TableHead>Rate to {homeCurrency}</TableHead>
                <TableHead className="w-10"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rates.map((r) => (
                <TableRow key={r.currency}>
                  <TableCell className="font-medium">{r.currency}</TableCell>
                  <TableCell>{r.rateToHome}</TableCell>
                  <TableCell>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={deleting}
                      onClick={() => {
                        startDelete(async () => {
                          await deleteExchangeRateAction(r.currency);
                          toast.success(`Removed ${r.currency}`);
                          router.refresh();
                        });
                      }}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <form id="add-rate-form" action={formAction} className="flex items-start gap-2">
        <Input name="currency" placeholder="EUR" maxLength={3} className="w-20 uppercase" required />
        <Input name="rateToHome" type="number" inputMode="decimal" step="0.0001" placeholder="1.08" className="w-28" required />
        <Button type="submit" size="sm" disabled={pending}>
          <Plus className="size-4" />
          {pending ? "Adding..." : "Add rate"}
        </Button>
      </form>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
