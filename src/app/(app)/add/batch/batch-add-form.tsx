"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { parseBatchText } from "@/lib/batch-parse";
import { queueExpense } from "@/lib/offline-queue";
import { CATEGORIES, CATEGORY_LABELS } from "@/lib/categories";
import { CheckCircle2, XCircle, Trash2, Plus, CloudOff } from "lucide-react";
import type { Category } from "@prisma/client";

type Person = { id: string; name: string };
type Group = {
  id: string;
  name: string;
  memberIds: string[];
  defaultSplitType: "EQUAL" | "PERCENTAGE" | "SHARES";
  defaultSplitValues: Record<string, string>;
};

type RowStatus = "draft" | "submitting" | "success" | "error" | "queued";

type Row = {
  id: string;
  date: string;
  description: string;
  amount: string;
  category: Category;
  targetKey: string; // "person:<id>" | "group:<id>" | ""
  status: RowStatus;
  error?: string;
};

function resolveTargetKey(text: string, people: Person[], groups: Group[]): string {
  const needle = text.trim().toLowerCase();
  if (!needle) return "";
  const exactGroup = groups.find((g) => g.name.toLowerCase() === needle);
  if (exactGroup) return `group:${exactGroup.id}`;
  const exactPerson = people.find((p) => p.name.toLowerCase() === needle);
  if (exactPerson) return `person:${exactPerson.id}`;
  const prefixGroup = groups.find((g) => g.name.toLowerCase().startsWith(needle));
  if (prefixGroup) return `group:${prefixGroup.id}`;
  const prefixPerson = people.find((p) => p.name.toLowerCase().startsWith(needle));
  if (prefixPerson) return `person:${prefixPerson.id}`;
  return "";
}

let nextId = 0;
function newRowId() {
  nextId += 1;
  return `row-${Date.now()}-${nextId}`;
}

export function BatchAddForm({ people, groups }: { people: Person[]; groups: Group[] }) {
  const [pasteText, setPasteText] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const targetOptions = useMemo(
    () => [
      ...groups.map((g) => ({ key: `group:${g.id}`, label: g.name })),
      ...people.map((p) => ({ key: `person:${p.id}`, label: p.name })),
    ],
    [people, groups],
  );

  function parsePaste() {
    const parsed = parseBatchText(pasteText);
    if (parsed.length === 0) {
      toast.error("Couldn't find any rows to parse. Check the format and try again.");
      return;
    }
    const newRows: Row[] = parsed.map((p) => ({
      id: newRowId(),
      date: p.date,
      description: p.description,
      amount: p.amount,
      category: p.category,
      targetKey: resolveTargetKey(p.withText, people, groups),
      status: "draft",
    }));
    setRows((prev) => [...prev, ...newRows]);
    setPasteText("");
  }

  function addBlankRow() {
    setRows((prev) => [
      ...prev,
      {
        id: newRowId(),
        date: new Date().toISOString().slice(0, 10),
        description: "",
        amount: "",
        category: "OTHER",
        targetKey: "",
        status: "draft",
      },
    ]);
  }

  function updateRow(id: string, patch: Partial<Row>) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch, status: "draft", error: undefined } : r)));
  }

  function removeRow(id: string) {
    setRows((prev) => prev.filter((r) => r.id !== id));
  }

  const readyRows = rows.filter(
    (r) => r.status !== "success" && r.description.trim() && Number(r.amount) > 0 && r.targetKey,
  );

  async function submitAll() {
    setSubmitting(true);
    let successCount = 0;
    let queuedCount = 0;
    let failCount = 0;

    for (const row of rows) {
      if (row.status === "success") continue;
      if (!row.description.trim() || !(Number(row.amount) > 0) || !row.targetKey) continue;

      const [targetType, targetId] = row.targetKey.split(":") as ["person" | "group", string];
      const group = targetType === "group" ? groups.find((g) => g.id === targetId) : undefined;

      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status: "submitting" } : r)));

      const payload = {
        amount: row.amount,
        description: row.description,
        targetType,
        targetId,
        category: row.category,
        splitType: group?.defaultSplitType ?? "EQUAL",
        splitValues: group?.defaultSplitType === "EQUAL" ? undefined : group?.defaultSplitValues,
      };

      if (!navigator.onLine) {
        await queueExpense(payload);
        setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status: "queued" } : r)));
        queuedCount++;
        continue;
      }

      try {
        const res = await fetch("/api/expenses/quick-add", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (res.ok) {
          setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status: "success" } : r)));
          successCount++;
        } else {
          setRows((prev) =>
            prev.map((r) => (r.id === row.id ? { ...r, status: "error", error: data.error } : r)),
          );
          failCount++;
        }
      } catch {
        await queueExpense(payload);
        setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status: "queued" } : r)));
        queuedCount++;
      }
    }

    setSubmitting(false);

    const parts = [];
    if (successCount) parts.push(`${successCount} added`);
    if (queuedCount) parts.push(`${queuedCount} queued offline`);
    if (failCount) parts.push(`${failCount} failed`);
    if (parts.length) toast[failCount ? "error" : "success"](parts.join(", "));
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Textarea
          value={pasteText}
          onChange={(e) => setPasteText(e.target.value)}
          placeholder={"Paste rows here, e.g.:\n2026-08-01\tGroceries\t42.50\tHousehold\tGroceries\n2026-08-02\tGas\t30\tJamie\tTransport"}
          rows={4}
        />
        <div className="flex items-center justify-between">
          <p className="text-xs text-muted-foreground">
            Columns: Date, Description, Amount, With (person or group name), Category (optional)
          </p>
          <Button type="button" size="sm" onClick={parsePaste} disabled={!pasteText.trim()}>
            Parse rows
          </Button>
        </div>
      </div>

      {rows.length > 0 && (
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10"></TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>With</TableHead>
                <TableHead>Category</TableHead>
                <TableHead className="w-10"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id} className={row.status === "error" ? "bg-destructive/5" : undefined}>
                  <TableCell>
                    {row.status === "success" && <CheckCircle2 className="size-4 text-emerald-600" />}
                    {row.status === "error" && (
                      <span title={row.error}>
                        <XCircle className="size-4 text-destructive" />
                      </span>
                    )}
                    {row.status === "queued" && <CloudOff className="size-4 text-muted-foreground" />}
                  </TableCell>
                  <TableCell>
                    <Input
                      type="date"
                      value={row.date}
                      onChange={(e) => updateRow(row.id, { date: e.target.value })}
                      className="w-36"
                      disabled={row.status === "success"}
                    />
                  </TableCell>
                  <TableCell>
                    <Input
                      value={row.description}
                      onChange={(e) => updateRow(row.id, { description: e.target.value })}
                      className="min-w-40"
                      disabled={row.status === "success"}
                    />
                  </TableCell>
                  <TableCell>
                    <Input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      value={row.amount}
                      onChange={(e) => updateRow(row.id, { amount: e.target.value })}
                      className="w-24"
                      disabled={row.status === "success"}
                    />
                  </TableCell>
                  <TableCell>
                    <Select
                      value={row.targetKey || undefined}
                      onValueChange={(v) => v && updateRow(row.id, { targetKey: v })}
                      disabled={row.status === "success"}
                    >
                      <SelectTrigger className={row.targetKey ? "w-36" : "w-36 border-destructive"}>
                        <SelectValue placeholder="Pick one">
                          {(v: string) => targetOptions.find((o) => o.key === v)?.label ?? "Pick one"}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {targetOptions.map((o) => (
                          <SelectItem key={o.key} value={o.key}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell>
                    <Select
                      value={row.category}
                      onValueChange={(v) => v && updateRow(row.id, { category: v as Category })}
                      disabled={row.status === "success"}
                    >
                      <SelectTrigger className="w-32">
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
                  </TableCell>
                  <TableCell>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => removeRow(row.id)}
                      disabled={row.status === "submitting"}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={addBlankRow}>
          <Plus className="size-4" />
          Add row
        </Button>
        {rows.length > 0 && (
          <Button type="button" size="sm" onClick={submitAll} disabled={submitting || readyRows.length === 0}>
            {submitting ? "Adding..." : `Add ${readyRows.length} expense${readyRows.length === 1 ? "" : "s"}`}
          </Button>
        )}
        <Link href="/" className="ml-auto text-sm text-muted-foreground underline">
          Done
        </Link>
      </div>
    </div>
  );
}
