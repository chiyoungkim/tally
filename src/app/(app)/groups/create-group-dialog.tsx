"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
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
import { createGroupAction, findDuplicateGroupAction } from "./actions";

type Person = { id: string; name: string };

export function CreateGroupDialog({ people }: { people: Person[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [error, setError] = useState<string | undefined>();
  const [pending, startTransition] = useTransition();

  function toggleMember(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));
  }

  function reset() {
    setName("");
    setSelectedIds([]);
    setError(undefined);
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) reset();
  }

  async function submit() {
    setError(undefined);
    if (selectedIds.length === 0) {
      setError("Pick at least one other member");
      return;
    }

    const match = await findDuplicateGroupAction(selectedIds);
    if (match) {
      setOpen(false);
      reset();
      router.push(`/groups/${match.id}`);
      return;
    }

    startTransition(async () => {
      const formData = new FormData();
      formData.set("name", name);
      for (const id of selectedIds) formData.append("memberIds", id);
      const result = await createGroupAction(undefined, formData);
      if (result) {
        setError(result);
      } else {
        setOpen(false);
        reset();
        router.refresh();
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={<Button size="sm" />}>
        <Plus className="size-4" />
        New group
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New group</DialogTitle>
        </DialogHeader>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="name">Group name</Label>
            <Input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              autoFocus
              placeholder="Cabin Trip 2026"
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label>Members</Label>
            {people.length === 0 ? (
              <p className="text-sm text-muted-foreground">Add people first from the People tab.</p>
            ) : (
              <div className="flex max-h-48 flex-col gap-2 overflow-y-auto rounded-md border p-3">
                {people.map((person) => (
                  <label key={person.id} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={selectedIds.includes(person.id)}
                      onCheckedChange={() => toggleMember(person.id)}
                    />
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
