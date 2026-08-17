"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { updateHomeCurrencyAction } from "./actions";

export function HomeCurrencyForm({ currentCurrency }: { currentCurrency: string }) {
  const [error, formAction, pending] = useActionState(updateHomeCurrencyAction, undefined);

  return (
    <form action={formAction} className="flex items-start gap-2">
      <div className="flex flex-col gap-1">
        <Input
          name="homeCurrency"
          defaultValue={currentCurrency}
          maxLength={3}
          className="w-24 uppercase"
          required
        />
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "Saving..." : "Save"}
      </Button>
    </form>
  );
}
