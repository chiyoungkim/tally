"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { ArchiveRestore } from "lucide-react";
import { setGroupArchivedAction } from "./actions";

export function UnarchiveButton({ groupId }: { groupId: string }) {
  const [pending, startTransition] = useTransition();

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={(e) => {
        e.preventDefault();
        startTransition(() => setGroupArchivedAction(groupId, false));
      }}
    >
      <ArchiveRestore className="size-4" />
      {pending ? "Restoring..." : "Unarchive"}
    </Button>
  );
}
