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
import { Checkbox } from "@/components/ui/checkbox";
import { Plus } from "lucide-react";
import { createGroupAction } from "./actions";

type Person = { id: string; name: string };

export function CreateGroupDialog({ people }: { people: Person[] }) {
  const [open, setOpen] = useState(false);
  const [error, formAction, pending] = useActionState(async (_: string | undefined, fd: FormData) => {
    const result = await createGroupAction(_, fd);
    if (!result) setOpen(false);
    return result;
  }, undefined);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" />}>
        <Plus className="size-4" />
        New group
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New group</DialogTitle>
        </DialogHeader>
        <form action={formAction} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="name">Group name</Label>
            <Input id="name" name="name" required autoFocus placeholder="Cabin Trip 2026" />
          </div>

          <div className="flex flex-col gap-2">
            <Label>Members</Label>
            {people.length === 0 ? (
              <p className="text-sm text-muted-foreground">Add people first from the People tab.</p>
            ) : (
              <div className="flex max-h-48 flex-col gap-2 overflow-y-auto rounded-md border p-3">
                {people.map((person) => (
                  <label key={person.id} className="flex items-center gap-2 text-sm">
                    <Checkbox name="memberIds" value={person.id} />
                    {person.name}
                  </label>
                ))}
              </div>
            )}
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <DialogFooter>
            <Button type="submit" disabled={pending || people.length === 0}>
              {pending ? "Creating..." : "Create group"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
