"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { formatMoney } from "@/lib/money";
import { bulkSetOccasionAction } from "../../expenses/actions";

type Candidate = {
  id: string;
  description: string;
  amount: string;
  currency: string;
  date: string;
  groupName: string | null;
  occasion: string | null;
};

export function AddExpensesDialog({
  occasionName,
  candidates,
}: {
  occasionName: string;
  candidates: Candidate[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, startTransition] = useTransition();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return candidates;
    return candidates.filter(
      (c) => c.description.toLowerCase().includes(q) || (c.groupName ?? "").toLowerCase().includes(q),
    );
  }, [candidates, query]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleClose(next: boolean) {
    setOpen(next);
    if (!next) {
      setQuery("");
      setSelected(new Set());
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogTrigger render={<Button type="button" variant="outline" size="sm" />}>
        <Plus className="size-4" />
        Add expenses
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add expenses to &ldquo;{occasionName}&rdquo;</DialogTitle>
        </DialogHeader>

        <Input
          placeholder="Search by description or group..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />

        <div className="flex max-h-80 flex-col gap-1 overflow-y-auto rounded-md border p-2">
          {filtered.length === 0 && (
            <p className="p-2 text-sm text-muted-foreground">No matching expenses found.</p>
          )}
          {filtered.map((c) => (
            <label
              key={c.id}
              className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 hover:bg-muted/50"
            >
              <Checkbox checked={selected.has(c.id)} onCheckedChange={() => toggle(c.id)} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm">{c.description}</div>
                <div className="truncate text-xs text-muted-foreground">
                  {format(new Date(c.date), "MMM d, yyyy")}
                  {c.groupName ? ` · ${c.groupName}` : " · Direct"}
                  {c.occasion ? ` · currently tagged "${c.occasion}"` : ""}
                </div>
              </div>
              <div className="text-sm text-muted-foreground">{formatMoney(c.amount, c.currency)}</div>
            </label>
          ))}
        </div>

        <DialogFooter showCloseButton>
          <Button
            type="button"
            disabled={selected.size === 0 || pending}
            onClick={() => {
              const ids = Array.from(selected);
              startTransition(async () => {
                const result = await bulkSetOccasionAction(ids, occasionName);
                if (result.error) {
                  toast.error(result.error);
                } else {
                  toast.success(`Added ${ids.length} expense${ids.length === 1 ? "" : "s"}`);
                  handleClose(false);
                  router.refresh();
                }
              });
            }}
          >
            {pending ? "Adding..." : `Add ${selected.size > 0 ? selected.size : ""}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
