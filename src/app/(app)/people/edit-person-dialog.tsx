"use client";

import { useActionState, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { updatePersonAction } from "./actions";
import { GamePalaceLinkSection } from "./game-palace-link-section";

type Person = {
  id: string;
  name: string;
  email: string | null;
  isGhost: boolean;
  hasPassword: boolean;
  googleLinked: boolean;
  gamePalaceUserId: string | null;
  role: "ADMIN" | "MEMBER";
  venmoHandle: string | null;
  paypalHandle: string | null;
};

export function EditPersonDialog({
  person,
  open,
  onOpenChange,
  gpConfigured = false,
}: {
  person: Person;
  gpConfigured?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [isGhost, setIsGhost] = useState(person.isGhost);
  const [isAdmin, setIsAdmin] = useState(person.role === "ADMIN");
  const [error, formAction, pending] = useActionState(async (_: string | undefined, fd: FormData) => {
    const result = await updatePersonAction(_, fd);
    if (!result) onOpenChange(false);
    return result;
  }, undefined);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit {person.name}</DialogTitle>
        </DialogHeader>
        <form action={formAction} className="flex flex-col gap-4">
          <input type="hidden" name="personId" value={person.id} />
          <input type="hidden" name="role" value={isGhost ? "MEMBER" : isAdmin ? "ADMIN" : "MEMBER"} />

          <div className="flex flex-col gap-2">
            <Label htmlFor="edit-name">Name</Label>
            <Input id="edit-name" name="name" defaultValue={person.name} required autoFocus />
          </div>

          <div className="flex items-center justify-between rounded-md border p-3">
            <div>
              <Label htmlFor="edit-isGhost">Ghost (no login)</Label>
              <p className="text-xs text-muted-foreground">Track their balance without giving them an account</p>
            </div>
            <Switch
              id="edit-isGhost"
              checked={isGhost}
              onCheckedChange={(checked) => {
                setIsGhost(checked);
                if (checked) setIsAdmin(false);
              }}
            />
          </div>

          {!isGhost && (
            <>
              <div className="flex flex-col gap-2">
                <Label htmlFor="edit-email">Email</Label>
                <Input id="edit-email" name="email" type="email" defaultValue={person.email ?? ""} required />
              </div>
              {person.googleLinked ? (
                <p className="rounded-md border p-3 text-xs text-muted-foreground">
                  Signs in with Google, so there is no password to set. They can unlink Google from their own
                  Account page.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  <Label htmlFor="edit-password">
                    {person.hasPassword ? "New password (leave blank to keep current)" : "Password"}
                  </Label>
                  <Input id="edit-password" name="password" type="password" required={!person.hasPassword} />
                </div>
              )}
              <div className="flex items-center justify-between rounded-md border p-3">
                <div>
                  <Label htmlFor="edit-isAdmin">Admin</Label>
                  <p className="text-xs text-muted-foreground">
                    Can manage the roster (add/edit/delete people) and app settings
                  </p>
                </div>
                <Switch id="edit-isAdmin" checked={isAdmin} onCheckedChange={setIsAdmin} />
              </div>
            </>
          )}

          <div className="flex flex-col gap-2">
            <Label htmlFor="edit-venmoHandle">Venmo username</Label>
            <Input id="edit-venmoHandle" name="venmoHandle" defaultValue={person.venmoHandle ?? ""} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="edit-paypalHandle">PayPal.me username</Label>
            <Input id="edit-paypalHandle" name="paypalHandle" defaultValue={person.paypalHandle ?? ""} />
          </div>

          {gpConfigured && open && <GamePalaceLinkSection personId={person.id} gpUserId={person.gamePalaceUserId} />}

          {error && <p className="text-sm text-destructive">{error}</p>}

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving..." : "Save changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
