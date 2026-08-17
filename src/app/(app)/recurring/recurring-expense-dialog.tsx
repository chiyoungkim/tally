"use client";

import { useActionState, useMemo, useState } from "react";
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
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { CATEGORIES, CATEGORY_LABELS } from "@/lib/categories";
import { Plus } from "lucide-react";
import { saveRecurringExpenseAction } from "./actions";
import type { Category } from "@prisma/client";

type Person = { id: string; name: string };
type Group = { id: string; name: string; memberIds: string[] };
type SplitType = "EQUAL" | "EXACT";

export type RecurringTemplateInitial = {
  templateId: string;
  description: string;
  amount: string;
  category: Category;
  groupId: string | null;
  payerId: string;
  participantIds: string[];
  splitType: SplitType;
  exactAmounts: Record<string, string>;
  interval: "WEEKLY" | "MONTHLY" | "YEARLY";
  nextOccurrence: string;
  leadDays: string;
};

const INTERVALS = [
  { value: "WEEKLY", label: "Weekly" },
  { value: "MONTHLY", label: "Monthly" },
  { value: "YEARLY", label: "Yearly" },
];

export function RecurringExpenseDialog({
  people,
  groups,
  currentUserId,
  homeCurrency,
  initialTemplate,
  open: controlledOpen,
  onOpenChange: setControlledOpen,
}: {
  people: Person[];
  groups: Group[];
  currentUserId: string;
  homeCurrency: string;
  initialTemplate?: RecurringTemplateInitial;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const isControlled = controlledOpen !== undefined;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = isControlled ? controlledOpen : uncontrolledOpen;
  const setOpen = isControlled ? setControlledOpen! : setUncontrolledOpen;

  const [error, formAction, pending] = useActionState(async (_: string | undefined, fd: FormData) => {
    const result = await saveRecurringExpenseAction(_, fd);
    if (!result) setOpen(false);
    return result;
  }, undefined);

  const allPeople = useMemo(() => [{ id: currentUserId, name: "You" }, ...people], [people, currentUserId]);

  const [description, setDescription] = useState(initialTemplate?.description ?? "");
  const [amount, setAmount] = useState(initialTemplate?.amount ?? "");
  const [category, setCategory] = useState<Category>(initialTemplate?.category ?? "RENT");
  const [groupId, setGroupId] = useState<string | null>(initialTemplate?.groupId ?? null);
  const [payerId, setPayerId] = useState(initialTemplate?.payerId ?? currentUserId);
  const [participantIds, setParticipantIds] = useState<string[]>(
    initialTemplate?.participantIds ?? [currentUserId],
  );
  const [splitType, setSplitType] = useState<SplitType>(initialTemplate?.splitType ?? "EQUAL");
  const [exactAmounts, setExactAmounts] = useState<Record<string, string>>(initialTemplate?.exactAmounts ?? {});
  const [interval, setInterval] = useState<"WEEKLY" | "MONTHLY" | "YEARLY">(initialTemplate?.interval ?? "MONTHLY");
  const [nextOccurrence, setNextOccurrence] = useState(
    initialTemplate?.nextOccurrence ?? (() => new Date().toISOString().slice(0, 10))(),
  );
  const [leadDays, setLeadDays] = useState(initialTemplate?.leadDays ?? "3");

  function onGroupChange(value: string | null) {
    if (!value || value === "none") {
      setGroupId(null);
      setParticipantIds([currentUserId]);
    } else {
      setGroupId(value);
      setParticipantIds(groups.find((g) => g.id === value)?.memberIds ?? []);
    }
  }

  function toggleParticipant(id: string) {
    setParticipantIds((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));
  }

  function buildPayload() {
    return {
      templateId: initialTemplate?.templateId,
      description,
      amount,
      currency: homeCurrency,
      category,
      groupId: groupId ?? undefined,
      payerId,
      participantIds,
      splitType,
      exactAmounts: splitType === "EXACT" ? exactAmounts : undefined,
      interval,
      nextOccurrence,
      leadDays,
    };
  }

  const participants = allPeople.filter((p) => participantIds.includes(p.id));
  const isEdit = Boolean(initialTemplate);

  const form = (
    <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{isEdit ? "Edit recurring expense" : "New recurring expense"}</DialogTitle>
      </DialogHeader>
      <form
        action={formAction}
        onSubmit={(e) => {
          const form = e.currentTarget;
          const payloadInput = form.elements.namedItem("payload") as HTMLInputElement;
          payloadInput.value = JSON.stringify(buildPayload());
        }}
        className="flex flex-col gap-4"
      >
        <input type="hidden" name="payload" />

        <div className="flex flex-col gap-2">
          <Label htmlFor="r-description">Description</Label>
          <Input
            id="r-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Rent"
            required
            autoFocus
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-2">
            <Label htmlFor="r-amount">Amount ({homeCurrency})</Label>
            <Input
              id="r-amount"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label>Category</Label>
            <Select value={category} onValueChange={(v) => v && setCategory(v as Category)}>
              <SelectTrigger className="w-full">
                <SelectValue>{(v: Category) => CATEGORY_LABELS[v] ?? v}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {CATEGORY_LABELS[c]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <Label>Group</Label>
          <Select value={groupId ?? "none"} onValueChange={onGroupChange}>
            <SelectTrigger className="w-full">
              <SelectValue>
                {(v: string) => (v === "none" || !v ? "No group (direct)" : groups.find((g) => g.id === v)?.name ?? v)}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">No group (direct)</SelectItem>
              {groups.map((g) => (
                <SelectItem key={g.id} value={g.id}>
                  {g.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-2">
          <Label>Paid by</Label>
          <Select value={payerId} onValueChange={(v) => v && setPayerId(v)}>
            <SelectTrigger className="w-full">
              <SelectValue>{(v: string) => allPeople.find((p) => p.id === v)?.name ?? v}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {allPeople.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-2">
          <Label>Split between</Label>
          <div className="flex flex-wrap gap-3 rounded-md border p-3">
            {allPeople.map((p) => (
              <label key={p.id} className="flex items-center gap-1.5 text-sm">
                <Checkbox checked={participantIds.includes(p.id)} onCheckedChange={() => toggleParticipant(p.id)} />
                {p.name}
              </label>
            ))}
          </div>
        </div>

        <Tabs value={splitType} onValueChange={(v) => v && setSplitType(v as SplitType)}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="EQUAL">Equal</TabsTrigger>
            <TabsTrigger value="EXACT">Exact</TabsTrigger>
          </TabsList>
          <TabsContent value="EQUAL" className="mt-3">
            <p className="text-sm text-muted-foreground">Split equally among {participants.length} people.</p>
          </TabsContent>
          <TabsContent value="EXACT" className="mt-3 flex flex-col gap-2">
            {participants.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-2">
                <span className="text-sm">{p.name}</span>
                <Input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  className="w-28"
                  value={exactAmounts[p.id] ?? ""}
                  onChange={(e) => setExactAmounts((prev) => ({ ...prev, [p.id]: e.target.value }))}
                />
              </div>
            ))}
          </TabsContent>
        </Tabs>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-2">
            <Label>Repeats</Label>
            <Select value={interval} onValueChange={(v) => v && setInterval(v as typeof interval)}>
              <SelectTrigger className="w-full">
                <SelectValue>{(v: string) => INTERVALS.find((i) => i.value === v)?.label ?? v}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {INTERVALS.map((i) => (
                  <SelectItem key={i.value} value={i.value}>
                    {i.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="r-next">Next occurrence</Label>
            <Input
              id="r-next"
              type="date"
              value={nextOccurrence}
              onChange={(e) => setNextOccurrence(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="r-lead">Create as editable draft this many days ahead</Label>
          <Input
            id="r-lead"
            type="number"
            inputMode="numeric"
            min="0"
            max="30"
            value={leadDays}
            onChange={(e) => setLeadDays(e.target.value)}
          />
        </div>

        {isEdit && (
          <p className="text-xs text-muted-foreground">
            Changes here don&apos;t affect a draft that&apos;s already been created &mdash; edit that separately from
            the Pending list.
          </p>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}

        <DialogFooter>
          <Button type="submit" disabled={pending}>
            {pending ? "Saving..." : isEdit ? "Save changes" : "Create"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );

  if (isControlled) {
    return (
      <Dialog open={open} onOpenChange={setOpen}>
        {form}
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" />}>
        <Plus className="size-4" />
        New recurring expense
      </DialogTrigger>
      {form}
    </Dialog>
  );
}
