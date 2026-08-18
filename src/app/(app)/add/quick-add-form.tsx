"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { queueExpense } from "@/lib/offline-queue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PersonAvatar } from "@/components/person-avatar";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { CATEGORIES, CATEGORY_ICONS, CATEGORY_LABELS, CATEGORY_COLORS } from "@/lib/categories";
import { guessCategory } from "@/lib/auto-category";
import { ChevronDown } from "lucide-react";
import type { Category } from "@prisma/client";

type Target = { type: "person" | "group"; id: string; name: string };
type Group = {
  id: string;
  name: string;
  memberIds: string[];
  defaultSplitType: "EQUAL" | "PERCENTAGE" | "SHARES";
  defaultSplitValues: Record<string, string>;
};
type SplitType = "EQUAL" | "EXACT" | "PERCENTAGE" | "SHARES";

const SPLIT_LABELS: Record<SplitType, string> = {
  EQUAL: "Equal",
  EXACT: "Exact amounts",
  PERCENTAGE: "By percentage",
  SHARES: "By shares",
};

export function QuickAddForm({
  currentUserId,
  people,
  groups,
  initialTarget,
}: {
  currentUserId: string;
  people: { id: string; name: string }[];
  groups: Group[];
  initialTarget: Target | null;
}) {
  const router = useRouter();
  const [target, setTarget] = useState<Target | null>(initialTarget);
  const [category, setCategory] = useState<Category>("OTHER");
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [pending, setPending] = useState(false);
  const [splitExpanded, setSplitExpanded] = useState(false);

  const group = target?.type === "group" ? groups.find((g) => g.id === target.id) : undefined;

  const [splitType, setSplitType] = useState<SplitType>(group?.defaultSplitType ?? "EQUAL");
  const [splitValues, setSplitValues] = useState<Record<string, string>>(group?.defaultSplitValues ?? {});

  const allPeople = useMemo(() => [{ id: currentUserId, name: "You" }, ...people], [people, currentUserId]);

  const participants = useMemo(() => {
    if (!target) return [];
    if (target.type === "group") {
      const ids = group?.memberIds ?? [];
      return allPeople.filter((p) => ids.includes(p.id));
    }
    return allPeople.filter((p) => p.id === currentUserId || p.id === target.id);
  }, [target, group, allPeople, currentUserId]);

  function selectTarget(t: Target) {
    setTarget(t);
    const g = t.type === "group" ? groups.find((x) => x.id === t.id) : undefined;
    setSplitType(g?.defaultSplitType ?? "EQUAL");
    setSplitValues(g?.defaultSplitValues ?? {});
    setSplitExpanded(false);
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!target) return;
    setError(undefined);

    if (splitType === "EXACT") {
      const total = participants.reduce((s, p) => s + Number(splitValues[p.id] ?? 0), 0);
      if (Math.round(total * 100) !== Math.round(Number(amount) * 100)) {
        setError("Exact amounts must add up to the total");
        return;
      }
    }
    if (splitType === "PERCENTAGE") {
      const total = participants.reduce((s, p) => s + Number(splitValues[p.id] ?? 0), 0);
      if (Math.round(total) !== 100) {
        setError("Percentages must add up to 100");
        return;
      }
    }

    setPending(true);
    const form = new FormData(e.currentTarget);
    const payload = {
      amount: String(form.get("amount")),
      description: String(form.get("description")),
      targetType: target.type,
      targetId: target.id,
      category,
      splitType,
      splitValues: splitType === "EQUAL" ? undefined : splitValues,
    };

    const returnTo = target.type === "group" ? `/groups/${target.id}` : `/people/${target.id}`;

    if (!navigator.onLine) {
      await queueExpense(payload);
      toast.info("You're offline — expense saved and will sync automatically");
      router.push(returnTo);
      return;
    }

    try {
      const res = await fetch("/api/expenses/quick-add", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Something went wrong");
        setPending(false);
        return;
      }
      router.push(returnTo);
      router.refresh();
    } catch {
      // network request itself failed -- treat as offline
      await queueExpense(payload);
      toast.info("You're offline — expense saved and will sync automatically");
      router.push(returnTo);
    }
  }

  if (!target) {
    return (
      <div className="mx-auto max-w-md">
        <h1 className="text-2xl font-semibold">Add expense</h1>
        <p className="mt-1 text-sm text-muted-foreground">Who is this with?</p>

        {groups.length > 0 && (
          <div className="mt-4">
            <p className="mb-2 text-xs font-medium text-muted-foreground uppercase">Groups</p>
            <div className="flex flex-col gap-1">
              {groups.map((g) => (
                <button
                  key={g.id}
                  onClick={() => selectTarget({ type: "group", id: g.id, name: g.name })}
                  className="flex items-center gap-3 rounded-md border p-3 text-left transition-colors hover:bg-muted/50"
                >
                  <span className="font-medium">{g.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mt-4">
          <p className="mb-2 text-xs font-medium text-muted-foreground uppercase">People</p>
          <div className="flex flex-col gap-1">
            {people.length === 0 && (
              <p className="text-sm text-muted-foreground">
                No one to split with yet. <Link href="/people" className="underline">Add a person</Link> first.
              </p>
            )}
            {people.map((p) => (
              <button
                key={p.id}
                onClick={() => selectTarget({ type: "person", id: p.id, name: p.name })}
                className="flex items-center gap-3 rounded-md border p-3 text-left transition-colors hover:bg-muted/50"
              >
                <PersonAvatar id={p.id} name={p.name} size="sm" />
                <span className="font-medium">{p.name}</span>
              </button>
            ))}
          </div>
        </div>

        <Link href="/add/batch" className="mt-6 inline-block text-sm text-muted-foreground underline">
          Add multiple expenses at once →
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">
          {target.type === "group" ? target.name : `With ${target.name}`}
        </h1>
        {!initialTarget && (
          <button
            type="button"
            onClick={() => setTarget(null)}
            className="text-sm text-muted-foreground underline"
          >
            change
          </button>
        )}
      </div>

      <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-5">
        <div>
          <Label htmlFor="amount" className="sr-only">
            Amount
          </Label>
          <div className="flex items-center gap-2 border-b pb-2">
            <span className="text-3xl text-muted-foreground">$</span>
            <Input
              id="amount"
              name="amount"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              placeholder="0.00"
              required
              autoFocus
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="border-none px-0 text-3xl font-semibold shadow-none focus-visible:ring-0 dark:bg-transparent"
            />
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="description">Description</Label>
          <Input
            id="description"
            name="description"
            placeholder="Dinner, gas, groceries..."
            required
            onChange={(e) => {
              if (categoryTouched) return;
              const guess = guessCategory(e.target.value);
              if (guess) setCategory(guess);
            }}
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label>Category</Label>
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map((c) => {
              const Icon = CATEGORY_ICONS[c];
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    setCategory(c);
                    setCategoryTouched(true);
                  }}
                  className={cn(
                    "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                    category === c
                      ? cn("border-transparent", CATEGORY_COLORS[c])
                      : "text-muted-foreground hover:bg-muted",
                  )}
                >
                  <Icon className="size-3.5" />
                  {CATEGORY_LABELS[c]}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-2 rounded-md border p-3">
          <button
            type="button"
            onClick={() => setSplitExpanded((v) => !v)}
            className="flex items-center justify-between text-sm"
          >
            <span className="text-muted-foreground">
              Split: <span className="font-medium text-foreground">{SPLIT_LABELS[splitType]}</span>
            </span>
            <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", splitExpanded && "rotate-180")} />
          </button>

          {!splitExpanded ? (
            <p className="text-xs text-muted-foreground">
              {splitType === "EQUAL"
                ? `Split equally${target.type === "group" ? " among the group" : ` between you and ${target.name}`}, paid by you.`
                : "Tap to review who owes what."}
            </p>
          ) : (
            <Tabs value={splitType} onValueChange={(v) => v && setSplitType(v as SplitType)} className="mt-1">
              <TabsList className="grid w-full grid-cols-4">
                <TabsTrigger value="EQUAL">Equal</TabsTrigger>
                <TabsTrigger value="EXACT">Exact</TabsTrigger>
                <TabsTrigger value="PERCENTAGE">%</TabsTrigger>
                <TabsTrigger value="SHARES">Shares</TabsTrigger>
              </TabsList>

              <TabsContent value="EQUAL" className="mt-2">
                <p className="text-xs text-muted-foreground">
                  Split evenly across {participants.length} people.
                </p>
              </TabsContent>

              <TabsContent value="EXACT" className="mt-2 flex flex-col gap-2">
                {participants.map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-2">
                    <span className="text-sm">{p.name}</span>
                    <Input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      className="w-24"
                      value={splitValues[p.id] ?? ""}
                      onChange={(e) => setSplitValues((prev) => ({ ...prev, [p.id]: e.target.value }))}
                    />
                  </div>
                ))}
              </TabsContent>

              <TabsContent value="PERCENTAGE" className="mt-2 flex flex-col gap-2">
                {participants.map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-2">
                    <span className="text-sm">{p.name}</span>
                    <div className="flex items-center gap-1">
                      <Input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        className="w-20"
                        value={splitValues[p.id] ?? ""}
                        onChange={(e) => setSplitValues((prev) => ({ ...prev, [p.id]: e.target.value }))}
                      />
                      <span className="text-sm text-muted-foreground">%</span>
                    </div>
                  </div>
                ))}
              </TabsContent>

              <TabsContent value="SHARES" className="mt-2 flex flex-col gap-2">
                {participants.map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-2">
                    <span className="text-sm">{p.name}</span>
                    <Input
                      type="number"
                      inputMode="numeric"
                      step="1"
                      className="w-24"
                      value={splitValues[p.id] ?? ""}
                      onChange={(e) => setSplitValues((prev) => ({ ...prev, [p.id]: e.target.value }))}
                    />
                  </div>
                ))}
              </TabsContent>
            </Tabs>
          )}
        </div>

        <p className="text-xs text-muted-foreground">
          <Link href={`/expenses/new?${target.type}=${target.id}`} className="underline">
            Need multiple payers or itemized receipts? Add details
          </Link>
        </p>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Adding..." : "Add expense"}
        </Button>
      </form>
    </div>
  );
}
