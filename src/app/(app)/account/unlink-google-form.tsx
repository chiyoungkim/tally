"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { unlinkGoogleAction } from "./google-actions";

export function UnlinkGoogleForm() {
  const [error, formAction, pending] = useActionState(unlinkGoogleAction, undefined);

  return (
    <form action={formAction} className="flex flex-col gap-3 border-t p-4">
      <p className="text-sm text-muted-foreground">
        To unlink Google, choose a new password. It becomes your way in as soon as Google is unlinked.
      </p>
      <div className="flex flex-col gap-2">
        <Label htmlFor="unlink-new-password">New password</Label>
        <Input id="unlink-new-password" name="newPassword" type="password" required minLength={6} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="unlink-confirm-password">Confirm new password</Label>
        <Input id="unlink-confirm-password" name="confirmPassword" type="password" required />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button type="submit" variant="outline" size="sm" disabled={pending} className="self-start">
        {pending ? "Unlinking..." : "Set password and unlink Google"}
      </Button>
    </form>
  );
}
