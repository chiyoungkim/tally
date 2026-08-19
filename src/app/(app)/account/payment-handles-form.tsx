"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updatePaymentHandlesAction } from "./actions";

export function PaymentHandlesForm({
  currentVenmoHandle,
  currentPaypalHandle,
}: {
  currentVenmoHandle: string;
  currentPaypalHandle: string;
}) {
  const router = useRouter();
  const [error, formAction, pending] = useActionState(async (_: string | undefined, fd: FormData) => {
    const result = await updatePaymentHandlesAction(_, fd);
    if (!result) {
      toast.success("Payment handles updated");
      router.refresh();
    }
    return result;
  }, undefined);

  return (
    <form action={formAction} className="flex flex-col gap-4 rounded-lg border p-4">
      <p className="text-xs text-muted-foreground">
        Used for the Settle Up deep link so others can pay you directly in Venmo or PayPal.
      </p>
      <div className="flex flex-col gap-2">
        <Label htmlFor="venmoHandle">Venmo username</Label>
        <Input id="venmoHandle" name="venmoHandle" placeholder="your-venmo-username" defaultValue={currentVenmoHandle} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="paypalHandle">PayPal.me username</Label>
        <Input id="paypalHandle" name="paypalHandle" placeholder="your-paypal-username" defaultValue={currentPaypalHandle} />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? "Saving..." : "Save"}
      </Button>
    </form>
  );
}
