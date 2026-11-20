"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { MoreVertical, Pencil, Archive, ArchiveRestore, Trash2 } from "lucide-react";
import { setPersonArchivedAction, deletePersonAction } from "./actions";
import { EditPersonDialog } from "./edit-person-dialog";

type Person = {
  id: string;
  name: string;
  email: string | null;
  isGhost: boolean;
  hasPassword: boolean;
  googleLinked: boolean;
  gamePalaceUserId: string | null;
  archivedAt: string | null;
  role: "ADMIN" | "MEMBER";
  venmoHandle: string | null;
  paypalHandle: string | null;
};

export function PersonSettingsMenu({
  person,
  navigateOnDelete,
  gpConfigured = false,
}: {
  person: Person;
  gpConfigured?: boolean;
  navigateOnDelete?: string;
}) {
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" />}>
          <MoreVertical className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setEditOpen(true)}>
            <Pencil className="size-4" />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={pending}
            onClick={() => {
              startTransition(async () => {
                await setPersonArchivedAction(person.id, !person.archivedAt);
                toast.success(person.archivedAt ? "Unarchived" : "Archived — hidden from new-expense pickers");
                router.refresh();
              });
            }}
          >
            {person.archivedAt ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
            {person.archivedAt ? "Unarchive" : "Archive"}
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            disabled={pending}
            onClick={() => {
              if (!window.confirm(`Delete ${person.name}? This can't be undone.`)) return;
              startTransition(async () => {
                const result = await deletePersonAction(person.id);
                if (result.error) {
                  toast.error(result.error);
                } else {
                  toast.success("Deleted");
                  if (navigateOnDelete) router.push(navigateOnDelete);
                  else router.refresh();
                }
              });
            }}
          >
            <Trash2 className="size-4" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <EditPersonDialog person={person} open={editOpen} onOpenChange={setEditOpen} gpConfigured={gpConfigured} />
    </>
  );
}
