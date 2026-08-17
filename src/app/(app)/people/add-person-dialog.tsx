"use client";

import { useActionState, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Plus } from "lucide-react";
import { createPersonAction } from "./actions";

export function AddPersonDialog() {
  const [open, setOpen] = useState(false);
  const [isGhost, setIsGhost] = useState(false);
  const [error, formAction, pending] = useActionState(async (_: string | undefined, fd: FormData) => {
    const result = await createPersonAction(_, fd);
    if (!result) {
      setOpen(false);
      setIsGhost(false);
    }
    return result;
  }, undefined);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" />}>
        <Plus className="size-4" />
        Add person
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a person</DialogTitle>
        </DialogHeader>
        <form action={formAction} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="name">Name</Label>
            <Input id="name" name="name" required autoFocus />
          </div>

          <div className="flex items-center justify-between rounded-md border p-3">
            <div>
              <Label htmlFor="isGhost">Ghost (no login)</Label>
              <p className="text-xs text-muted-foreground">
                Track their balance without giving them an account
              </p>
            </div>
            <Switch
              id="isGhost"
              name="isGhost"
              checked={isGhost}
              onCheckedChange={setIsGhost}
            />
          </div>

          {!isGhost && (
            <>
              <div className="flex flex-col gap-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" name="email" type="email" required={!isGhost} />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="password">Initial password</Label>
                <Input id="password" name="password" type="password" required={!isGhost} />
              </div>
            </>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Adding..." : "Add person"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
