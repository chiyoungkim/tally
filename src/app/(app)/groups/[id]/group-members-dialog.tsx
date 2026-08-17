"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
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
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { PersonAvatar } from "@/components/person-avatar";
import { X, Plus } from "lucide-react";
import { renameGroupAction, addGroupMemberAction, removeGroupMemberAction } from "./actions";

type Member = { id: string; name: string };
type Person = { id: string; name: string };

export function GroupMembersDialog({
  groupId,
  groupName,
  members,
  allPeople,
  currentUserId,
  open,
  onOpenChange,
}: {
  groupId: string;
  groupName: string;
  members: Member[];
  allPeople: Person[];
  currentUserId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [error, formAction, pending] = useActionState(renameGroupAction, undefined);
  const [addPersonId, setAddPersonId] = useState<string | undefined>();
  const [busy, startTransition] = useTransition();

  const nonMembers = allPeople.filter((p) => !members.some((m) => m.id === p.id));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Group settings</DialogTitle>
        </DialogHeader>

        <form action={formAction} className="flex flex-col gap-2">
          <input type="hidden" name="groupId" value={groupId} />
          <Label htmlFor="group-name">Name</Label>
          <div className="flex gap-2">
            <Input id="group-name" name="name" defaultValue={groupName} required />
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? "Saving..." : "Rename"}
            </Button>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </form>

        <div className="flex flex-col gap-2">
          <Label>Members</Label>
          <div className="flex flex-col gap-2 rounded-md border p-3">
            {members.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <PersonAvatar id={m.id} name={m.name} size="sm" />
                  <span className="text-sm">
                    {m.name}
                    {m.id === currentUserId ? " (you)" : ""}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={busy}
                  onClick={() => {
                    startTransition(async () => {
                      const result = await removeGroupMemberAction(groupId, m.id);
                      if (result.error) toast.error(result.error);
                      else {
                        toast.success(`Removed ${m.name}`);
                        router.refresh();
                      }
                    });
                  }}
                >
                  <X className="size-4" />
                </Button>
              </div>
            ))}
          </div>

          {nonMembers.length > 0 && (
            <div className="flex gap-2">
              <Select value={addPersonId} onValueChange={(v) => setAddPersonId(v ?? undefined)}>
                <SelectTrigger className="flex-1">
                  <SelectValue placeholder="Add a person">
                    {(v: string) => nonMembers.find((p) => p.id === v)?.name ?? "Add a person"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {nonMembers.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                size="sm"
                disabled={!addPersonId || busy}
                onClick={() => {
                  if (!addPersonId) return;
                  startTransition(async () => {
                    const result = await addGroupMemberAction(groupId, addPersonId);
                    if (result.error) toast.error(result.error);
                    else {
                      toast.success("Added");
                      setAddPersonId(undefined);
                      router.refresh();
                    }
                  });
                }}
              >
                <Plus className="size-4" />
                Add
              </Button>
            </div>
          )}
        </div>

        <DialogFooter showCloseButton />
      </DialogContent>
    </Dialog>
  );
}
