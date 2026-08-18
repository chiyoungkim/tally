"use client";

import { useRef } from "react";
import Link from "next/link";
import { MoreVertical, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLinkItem,
} from "@/components/ui/dropdown-menu";
import { deleteExpenseAction } from "@/app/(app)/expenses/actions";
import { deleteSettlementAction } from "@/app/(app)/settle/actions";

export function ActivityRowMenu({
  type,
  id,
  returnTo,
}: {
  type: "expense" | "settlement";
  id: string;
  returnTo: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const editHref = type === "expense" ? `/expenses/${id}/edit` : `/settle/${id}/edit`;
  const deleteAction =
    type === "expense"
      ? deleteExpenseAction.bind(null, id, returnTo)
      : deleteSettlementAction.bind(null, id, returnTo);

  return (
    <>
      <form ref={formRef} action={deleteAction} className="hidden" />
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" />}>
          <MoreVertical className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLinkItem render={<Link href={editHref} />} closeOnClick>
            <Pencil className="size-4" />
            Edit
          </DropdownMenuLinkItem>
          <DropdownMenuItem
            variant="destructive"
            onClick={() => {
              if (window.confirm("Delete this? This can't be undone.")) {
                formRef.current?.requestSubmit();
              }
            }}
          >
            <Trash2 className="size-4" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
