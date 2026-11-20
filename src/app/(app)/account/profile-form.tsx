"use client";

import { useActionState, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateProfileAction } from "./actions";

export function ProfileForm({
  currentName,
  currentEmail,
  requirePassword,
}: {
  currentName: string;
  currentEmail: string;
  requirePassword: boolean;
}) {
  const router = useRouter();
  const passwordRef = useRef<HTMLInputElement>(null);
  const [error, formAction, pending] = useActionState(async (_: string | undefined, fd: FormData) => {
    const result = await updateProfileAction(_, fd);
    if (!result) {
      if (passwordRef.current) passwordRef.current.value = "";
      toast.success("Profile updated");
      router.refresh();
    }
    return result;
  }, undefined);

  return (
    <form action={formAction} className="flex flex-col gap-4 rounded-lg border p-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="name">Name</Label>
        <Input id="name" name="name" defaultValue={currentName} required />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" defaultValue={currentEmail} required />
      </div>
      {requirePassword && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="currentPassword">Current password</Label>
          <Input ref={passwordRef} id="currentPassword" name="currentPassword" type="password" required />
          <p className="text-xs text-muted-foreground">Required to confirm changes to your profile.</p>
        </div>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? "Saving..." : "Save changes"}
      </Button>
    </form>
  );
}
