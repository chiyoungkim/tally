"use client";

import { useActionState } from "react";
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
}) {
  const [error, formAction, pending] = useActionState(settleAction, undefined);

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
          defaultValue={amount}
          required
          autoFocus
        />
      </div>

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
