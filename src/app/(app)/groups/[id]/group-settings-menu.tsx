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
import { MoreVertical, Archive, Users, LogOut } from "lucide-react";
import { setGroupArchivedAction } from "../actions";
import { leaveGroupAction } from "./actions";
import { GroupMembersDialog } from "./group-members-dialog";

type Member = { id: string; name: string };
type Person = { id: string; name: string };

export function GroupSettingsMenu({
  groupId,
  groupName,
  members,
  allPeople,
  currentUserId,
}: {
  groupId: string;
  groupName: string;
  members: Member[];
  allPeople: Person[];
  currentUserId: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [membersOpen, setMembersOpen] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" />}>
          <MoreVertical className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setMembersOpen(true)}>
            <Users className="size-4" />
            Manage members
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={pending}
            onClick={() => {
              if (!window.confirm("Archive this group? You can restore it later from the archived groups list.")) return;
              startTransition(async () => {
                await setGroupArchivedAction(groupId, true);
                router.push("/groups");
              });
            }}
          >
            <Archive className="size-4" />
            Archive group
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            disabled={pending}
            onClick={() => {
              if (!window.confirm("Leave this group?")) return;
              startTransition(async () => {
                const result = await leaveGroupAction(groupId);
                if (result.error) {
                  toast.error(result.error);
                } else {
                  toast.success("Left the group");
                  router.push("/groups");
                }
              });
            }}
          >
            <LogOut className="size-4" />
            Leave group
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <GroupMembersDialog
        groupId={groupId}
        groupName={groupName}
        members={members}
        allPeople={allPeople}
        currentUserId={currentUserId}
        open={membersOpen}
        onOpenChange={setMembersOpen}
      />
    </>
  );
}
