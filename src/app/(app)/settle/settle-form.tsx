"use client";

import { useActionState, useState } from "react";
import { settleAction } from "./actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";

const METHODS = [
  { value: "CASH", label: "Cash" },
  { value: "VENMO", label: "Venmo" },
  { value: "ZELLE", label: "Zelle" },
  { value: "PAYPAL", label: "PayPal" },
  { value: "BANK_TRANSFER", label: "Bank transfer" },
  { value: "OTHER", label: "Other" },
];

export function SettleForm({
  settlementId,
  fromPersonId,
  toPersonId,
  fromName,
  toName,
  amount,
  currency,
  method,
  date,
  note,
  groupId,
  returnTo,
  toVenmoHandle,
  toPaypalHandle,
}: {
  settlementId?: string;
  fromPersonId: string;
  toPersonId: string;
  fromName: string;
  toName: string;
  amount: string;
  currency: string;
  method?: string;
  date?: string;
  note?: string;
  groupId?: string;
  returnTo: string;
  toVenmoHandle?: string | null;
  toPaypalHandle?: string | null;
}) {
  const [error, formAction, pending] = useActionState(settleAction, undefined);
  const [amountValue, setAmountValue] = useState(amount);

  // Only the viewer paying someone else gets a deep link -- doesn't make sense otherwise
  // (they're either receiving the payment, or just recording a debt between two other people).
  const showPayLink = fromName === "You" && Number(amountValue) > 0 && (toVenmoHandle || toPaypalHandle);
  const venmoUrl =
    toVenmoHandle &&
    `https://venmo.com/${toVenmoHandle}?txn=pay&amount=${encodeURIComponent(amountValue)}&note=${encodeURIComponent(note ?? "Tally settle up")}`;
  const paypalUrl = toPaypalHandle && `https://paypal.me/${toPaypalHandle}/${encodeURIComponent(amountValue)}`;

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {settlementId && <input type="hidden" name="settlementId" value={settlementId} />}
      <input type="hidden" name="fromPersonId" value={fromPersonId} />
      <input type="hidden" name="toPersonId" value={toPersonId} />
      <input type="hidden" name="currency" value={currency} />
      {groupId && <input type="hidden" name="groupId" value={groupId} />}
      <input type="hidden" name="returnTo" value={returnTo} />

      <p className="text-sm">
        <span className="font-medium">{fromName}</span> paid <span className="font-medium">{toName}</span>
      </p>

      <div className="flex flex-col gap-2">
        <Label htmlFor="amount">Amount</Label>
        <Input
          id="amount"
          name="amount"
          type="number"
          inputMode="decimal"
          step="0.01"
          min="0.01"
          value={amountValue}
          onChange={(e) => setAmountValue(e.target.value)}
          required
          autoFocus
        />
      </div>

      {showPayLink && (
        <div className="flex flex-col gap-2 rounded-md border p-3">
          <p className="text-xs text-muted-foreground">
            Pay {toName} directly, then record it below once it&apos;s sent.
          </p>
          <div className="flex gap-2">
            {venmoUrl && (
              <Button
                variant="outline"
                size="sm"
                nativeButton={false}
                render={<a href={venmoUrl} target="_blank" rel="noopener noreferrer" />}
              >
                Pay with Venmo
              </Button>
            )}
            {paypalUrl && (
              <Button
                variant="outline"
                size="sm"
                nativeButton={false}
                render={<a href={paypalUrl} target="_blank" rel="noopener noreferrer" />}
              >
                Pay with PayPal
              </Button>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <Label>Method</Label>
        <Select name="method" defaultValue={method ?? "VENMO"}>
          <SelectTrigger className="w-full">
            <SelectValue>{(v: string) => METHODS.find((m) => m.value === v)?.label ?? v}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {METHODS.map((m) => (
              <SelectItem key={m.value} value={m.value}>
                {m.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="date">Date</Label>
        <Input id="date" name="date" type="date" defaultValue={date ?? new Date().toISOString().slice(0, 10)} required />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="note">Note</Label>
        <Input id="note" name="note" placeholder="Optional" defaultValue={note} />
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <Button type="submit" disabled={pending}>
        {pending ? "Saving..." : settlementId ? "Save changes" : "Record payment"}
      </Button>
    </form>
  );
}
