"use client";

import { useActionState, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { saveExpenseAction } from "../actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { CATEGORIES, CATEGORY_LABELS } from "@/lib/categories";
import { guessCategory } from "@/lib/auto-category";
import { Trash2, Plus } from "lucide-react";
import type { Category } from "@prisma/client";

type Person = { id: string; name: string };
type Group = {
  id: string;
  name: string;
  memberIds: string[];
  defaultSplitType: "EQUAL" | "PERCENTAGE" | "SHARES";
  defaultSplitValues: Record<string, string>;
};
type SplitType = "EQUAL" | "EXACT" | "PERCENTAGE" | "SHARES" | "ITEMIZED";
type ItemInput = { description: string; amount: string; assignedPersonIds: string[] };

export type ExpenseFormInitial = {
  expenseId?: string;
  description: string;
  amount: string;
  currency: string;
  date: string;
  category: Category;
  groupId: string | null;
  participantIds: string[];
  payers: { personId: string; amount: string }[];
  splitType: SplitType;
  exactAmounts: Record<string, string>;
  percentages: Record<string, string>;
  shares: Record<string, string>;
  items: ItemInput[];
  taxAmount: string;
  tipAmount: string;
  notes: string;
  receiptUrl?: string;
  occasion?: string;
};

export function ExpenseForm({
  people,
  groups,
  currentUserId,
  homeCurrency,
  blobConfigured,
  initialGroupId,
  initialPersonId,
  initialExpense,
  occasionSuggestions = [],
  gpSource,
}: {
  people: Person[];
  groups: Group[];
  currentUserId: string;
  homeCurrency: string;
  blobConfigured: boolean;
  initialGroupId?: string;
  initialPersonId?: string;
  initialExpense?: ExpenseFormInitial;
  occasionSuggestions?: string[];
  /** "<kind>:<id>" of the Game Palace trip this was pulled from. Carried in the form only: no existing
   *  plaintext column fits, and encrypted columns are off limits, so it is not persisted. */
  gpSource?: string;
}) {
  const router = useRouter();
  const [error, formAction, pending] = useActionState(saveExpenseAction, undefined);

  const [description, setDescription] = useState(initialExpense?.description ?? "");
  const [amount, setAmount] = useState(initialExpense?.amount ?? "");
  const [currency, setCurrency] = useState(initialExpense?.currency ?? homeCurrency);
  const [date, setDate] = useState(initialExpense?.date ?? (() => new Date().toISOString().slice(0, 10))());
  const [category, setCategory] = useState<Category>(initialExpense?.category ?? "OTHER");
  const [categoryTouched, setCategoryTouched] = useState(Boolean(initialExpense?.expenseId));
  const [groupId, setGroupId] = useState<string | null>(initialExpense?.groupId ?? initialGroupId ?? null);
  const [notes, setNotes] = useState(initialExpense?.notes ?? "");
  const [occasion, setOccasion] = useState(initialExpense?.occasion ?? "");
  const [uploading, setUploading] = useState(false);
  const [receiptUrl, setReceiptUrl] = useState<string | undefined>(initialExpense?.receiptUrl);

  const allPeople = useMemo(
    () => [{ id: currentUserId, name: "You" }, ...people],
    [people, currentUserId],
  );

  const defaultParticipants = useMemo(() => {
    if (initialExpense) return initialExpense.participantIds;
    if (groupId) return groups.find((g) => g.id === groupId)?.memberIds ?? [];
    if (initialPersonId) return [currentUserId, initialPersonId];
    return [currentUserId];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [participantIds, setParticipantIds] = useState<string[]>(defaultParticipants);
  const [payers, setPayers] = useState<{ personId: string; amount: string }[]>(
    initialExpense?.payers ?? [{ personId: currentUserId, amount: "" }],
  );

  const initialGroupDefault = !initialExpense && groupId ? groups.find((g) => g.id === groupId) : undefined;

  const [splitType, setSplitType] = useState<SplitType>(
    initialExpense?.splitType ?? initialGroupDefault?.defaultSplitType ?? "EQUAL",
  );
  const [exactAmounts, setExactAmounts] = useState<Record<string, string>>(initialExpense?.exactAmounts ?? {});
  const [percentages, setPercentages] = useState<Record<string, string>>(
    initialExpense?.percentages ??
      (initialGroupDefault?.defaultSplitType === "PERCENTAGE" ? initialGroupDefault.defaultSplitValues : {}),
  );
  const [shares, setShares] = useState<Record<string, string>>(
    initialExpense?.shares ??
      (initialGroupDefault?.defaultSplitType === "SHARES" ? initialGroupDefault.defaultSplitValues : {}),
  );
  const [items, setItems] = useState<ItemInput[]>(initialExpense?.items ?? []);
  const [taxAmount, setTaxAmount] = useState(initialExpense?.taxAmount ?? "");
  const [tipAmount, setTipAmount] = useState(initialExpense?.tipAmount ?? "");

  function toggleParticipant(id: string) {
    setParticipantIds((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));
  }

  function onGroupChange(value: string | null) {
    if (!value || value === "none") {
      setGroupId(null);
      setParticipantIds([currentUserId]);
      setSplitType("EQUAL");
      return;
    }

    setGroupId(value);
    const g = groups.find((x) => x.id === value);
    setParticipantIds(g?.memberIds ?? []);
    setSplitType(g?.defaultSplitType ?? "EQUAL");
    setPercentages(g?.defaultSplitType === "PERCENTAGE" ? g.defaultSplitValues : {});
    setShares(g?.defaultSplitType === "SHARES" ? g.defaultSplitValues : {});
  }

  function addItem() {
    setItems((prev) => [...prev, { description: "", amount: "", assignedPersonIds: [...participantIds] }]);
  }

  async function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await fetch(`/api/receipt-upload?filename=${encodeURIComponent(file.name)}`, {
        method: "POST",
        body: file,
      });
      if (res.ok) {
        const data = await res.json();
        setReceiptUrl(data.url);
      }
    } finally {
      setUploading(false);
    }
  }

  function buildPayload() {
    const effectivePayers = payers.length === 1 ? [{ ...payers[0], amount }] : payers;
    return {
      expenseId: initialExpense?.expenseId,
      description,
      amount,
      currency,
      date,
      category,
      groupId,
      participantIds,
      payers: effectivePayers,
      splitType,
      exactAmounts,
      percentages,
      shares,
      items: splitType === "ITEMIZED" ? items : undefined,
      taxAmount: splitType === "ITEMIZED" ? taxAmount : undefined,
      tipAmount: splitType === "ITEMIZED" ? tipAmount : undefined,
      receiptUrl,
      notes,
      occasion,
    };
  }

  const participants = allPeople.filter((p) => participantIds.includes(p.id));
  const equalPreview = amount && participantIds.length > 0 ? (Number(amount) / participantIds.length).toFixed(2) : "0.00";

  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        const form = e.currentTarget;
        const payloadInput = form.elements.namedItem("payload") as HTMLInputElement;
        payloadInput.value = JSON.stringify(buildPayload());
      }}
      className="flex flex-col gap-6"
    >
      <input type="hidden" name="payload" />
      {gpSource && <input type="hidden" name="gpSource" value={gpSource} />}

      <div className="grid grid-cols-2 gap-4">
        <div className="col-span-2 flex flex-col gap-2">
          <Label htmlFor="description">Description</Label>
          <Input
            id="description"
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              if (!categoryTouched) {
                const guess = guessCategory(e.target.value);
                if (guess) setCategory(guess);
              }
            }}
            required
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="amount">Amount</Label>
          <Input
            id="amount"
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
          <Label htmlFor="currency">Currency</Label>
          <Input
            id="currency"
            value={currency}
            maxLength={3}
            onChange={(e) => setCurrency(e.target.value.toUpperCase())}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="date">Date</Label>
          <Input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </div>
        <div className="flex flex-col gap-2">
          <Label>Category</Label>
          <Select
            value={category}
            onValueChange={(v) => {
              if (v) {
                setCategory(v as Category);
                setCategoryTouched(true);
              }
            }}
          >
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
        <div className="flex flex-col gap-2">
          {payers.map((payer, i) => (
            <div key={i} className="flex items-center gap-2">
              <Select
                value={payer.personId}
                onValueChange={(v) =>
                  v && setPayers((prev) => prev.map((p, idx) => (idx === i ? { ...p, personId: v } : p)))
                }
              >
                <SelectTrigger className="flex-1">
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
              {payers.length > 1 ? (
                <Input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  placeholder="0.00"
                  className="w-28"
                  value={payer.amount}
                  onChange={(e) =>
                    setPayers((prev) => prev.map((p, idx) => (idx === i ? { ...p, amount: e.target.value } : p)))
                  }
                />
              ) : (
                <span className="w-28 text-right text-sm text-muted-foreground">full amount</span>
              )}
              {payers.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setPayers((prev) => prev.filter((_, idx) => idx !== i))}
                >
                  <Trash2 className="size-4" />
                </Button>
              )}
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            onClick={() => setPayers((prev) => [...prev, { personId: currentUserId, amount: "" }])}
          >
            <Plus className="size-4" />
            Add payer
          </Button>
        </div>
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

      <div className="flex flex-col gap-3">
        <Label>Split method</Label>
        <Tabs value={splitType} onValueChange={(v) => setSplitType(v as SplitType)} className="gap-3">
          <TabsList className="grid w-full grid-cols-5">
            <TabsTrigger value="EQUAL">Equal</TabsTrigger>
            <TabsTrigger value="EXACT">Exact</TabsTrigger>
            <TabsTrigger value="PERCENTAGE">%</TabsTrigger>
            <TabsTrigger value="SHARES">Shares</TabsTrigger>
            <TabsTrigger value="ITEMIZED">Items</TabsTrigger>
          </TabsList>

          <TabsContent value="EQUAL" className="mt-3">
            <p className="text-sm text-muted-foreground">
              Split equally among {participants.length} people (~{equalPreview} each).
            </p>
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

          <TabsContent value="PERCENTAGE" className="mt-3 flex flex-col gap-2">
            {participants.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-2">
                <span className="text-sm">{p.name}</span>
                <div className="flex items-center gap-1">
                  <Input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    className="w-24"
                    value={percentages[p.id] ?? ""}
                    onChange={(e) => setPercentages((prev) => ({ ...prev, [p.id]: e.target.value }))}
                  />
                  <span className="text-sm text-muted-foreground">%</span>
                </div>
              </div>
            ))}
          </TabsContent>

          <TabsContent value="SHARES" className="mt-3 flex flex-col gap-2">
            {participants.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-2">
                <span className="text-sm">{p.name}</span>
                <Input
                  type="number"
                  inputMode="numeric"
                  step="1"
                  className="w-24"
                  value={shares[p.id] ?? ""}
                  onChange={(e) => setShares((prev) => ({ ...prev, [p.id]: e.target.value }))}
                />
              </div>
            ))}
          </TabsContent>

          <TabsContent value="ITEMIZED" className="mt-3 flex flex-col gap-3">
            {items.map((item, i) => (
              <div key={i} className="flex flex-col gap-2 rounded-md border p-3">
                <div className="flex items-center gap-2">
                  <Input
                    placeholder="Item description"
                    value={item.description}
                    onChange={(e) =>
                      setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, description: e.target.value } : it)))
                    }
                  />
                  <Input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    placeholder="0.00"
                    className="w-24"
                    value={item.amount}
                    onChange={(e) =>
                      setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, amount: e.target.value } : it)))
                    }
                  />
                  <Button type="button" variant="ghost" size="icon-sm" onClick={() => setItems((prev) => prev.filter((_, idx) => idx !== i))}>
                    <Trash2 className="size-4" />
                  </Button>
                </div>
                <div className="flex flex-wrap gap-3">
                  {participants.map((p) => (
                    <label key={p.id} className="flex items-center gap-1.5 text-xs">
                      <Checkbox
                        checked={item.assignedPersonIds.includes(p.id)}
                        onCheckedChange={() =>
                          setItems((prev) =>
                            prev.map((it, idx) =>
                              idx === i
                                ? {
                                    ...it,
                                    assignedPersonIds: it.assignedPersonIds.includes(p.id)
                                      ? it.assignedPersonIds.filter((id) => id !== p.id)
                                      : [...it.assignedPersonIds, p.id],
                                  }
                                : it,
                            ),
                          )
                        }
                      />
                      {p.name}
                    </label>
                  ))}
                </div>
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" className="self-start" onClick={addItem}>
              <Plus className="size-4" />
              Add item
            </Button>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-2">
                <Label htmlFor="tax">Tax</Label>
                <Input id="tax" type="number" inputMode="decimal" step="0.01" value={taxAmount} onChange={(e) => setTaxAmount(e.target.value)} />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="tip">Tip</Label>
                <Input id="tip" type="number" inputMode="decimal" step="0.01" value={tipAmount} onChange={(e) => setTipAmount(e.target.value)} />
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="receipt">Receipt photo</Label>
        {blobConfigured ? (
          <>
            <Input id="receipt" type="file" accept="image/*" onChange={onFileChange} disabled={uploading} />
            {uploading && <p className="text-xs text-muted-foreground">Uploading...</p>}
            {receiptUrl && <p className="text-xs text-emerald-600">Receipt attached</p>}
          </>
        ) : (
          <p className="text-xs text-muted-foreground">
            Configure BLOB_READ_WRITE_TOKEN to enable receipt uploads.
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="occasion">Occasion</Label>
        <Input
          id="occasion"
          list="occasion-suggestions"
          value={occasion}
          onChange={(e) => setOccasion(e.target.value)}
          placeholder="Cabin Trip 2026 (optional)"
        />
        <datalist id="occasion-suggestions">
          {occasionSuggestions.map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
        <p className="text-xs text-muted-foreground">
          Tag this expense so it shows up together with others under{" "}
          <Link href="/occasions" className="underline">
            Occasions
          </Link>
          , regardless of which group it&apos;s split in.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="notes">Notes</Label>
        <Textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : initialExpense?.expenseId ? "Save changes" : "Save expense"}
        </Button>
        <Button type="button" variant="outline" onClick={() => router.back()}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
