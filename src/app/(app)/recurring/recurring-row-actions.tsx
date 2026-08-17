"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { Pause, Play, Trash2, Pencil } from "lucide-react";
import { toggleRecurringExpenseAction, deleteRecurringExpenseAction } from "./actions";
import { RecurringExpenseDialog, type RecurringTemplateInitial } from "./recurring-expense-dialog";

type Person = { id: string; name: string };
type Group = { id: string; name: string; memberIds: string[] };

export function RecurringRowActions({
  active,
  template,
  people,
  groups,
  currentUserId,
  homeCurrency,
}: {
  active: boolean;
  template: RecurringTemplateInitial;
  people: Person[];
  groups: Group[];
  currentUserId: string;
  homeCurrency: string;
}) {
  const [editOpen, setEditOpen] = useState(false);
  const id = template.templateId;

  return (
    <div className="flex items-center gap-1">
      <Button type="button" size="icon-sm" variant="ghost" title="Edit" onClick={() => setEditOpen(true)}>
        <Pencil className="size-4" />
      </Button>
      <form action={toggleRecurringExpenseAction.bind(null, id, !active)}>
        <Button type="submit" size="icon-sm" variant="ghost" title={active ? "Pause" : "Resume"}>
          {active ? <Pause className="size-4" /> : <Play className="size-4" />}
        </Button>
      </form>
      <form action={deleteRecurringExpenseAction.bind(null, id)}>
        <ConfirmSubmitButton
          size="icon-sm"
          variant="ghost"
          confirmMessage="Delete this recurring expense template? Past posted expenses are kept."
        >
          <Trash2 className="size-4" />
        </ConfirmSubmitButton>
      </form>
      <RecurringExpenseDialog
        people={people}
        groups={groups}
        currentUserId={currentUserId}
        homeCurrency={homeCurrency}
        initialTemplate={template}
        open={editOpen}
        onOpenChange={setEditOpen}
      />
    </div>
  );
}
