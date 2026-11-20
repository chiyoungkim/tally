"use client";

import { useState } from "react";
import { GpPullSheet } from "./gp-pull-sheet";
import { TripResolver, type TripApplied } from "./trip-resolver";
import { buildGpInitial } from "@/lib/game-palace/prefill";
import type { TripResolution } from "@/lib/game-palace/resolve";
import { ExpenseForm, type ExpenseFormInitial } from "./expense-form";
import { ReceiptScanButton } from "./receipt-scan-button";
import { guessCategory } from "@/lib/auto-category";
import type { ScannedReceipt } from "@/lib/receipt-scan";
import type { Category } from "@prisma/client";

type Person = { id: string; name: string };
type Group = {
  id: string;
  name: string;
  memberIds: string[];
  defaultSplitType: "EQUAL" | "PERCENTAGE" | "SHARES";
  defaultSplitValues: Record<string, string>;
};

export function NewExpenseClient({
  people: initialPeople,
  groups: initialGroups,
  gpConfigured = false,
  gpDeepLink,
  currentUserId,
  homeCurrency,
  blobConfigured,
  scanConfigured,
  initialGroupId,
  initialPersonId,
  occasionSuggestions,
}: {
  people: Person[];
  groups: Group[];
  gpConfigured?: boolean;
  /** Server-resolved trip from a Game Palace "Split this in Tally" deep link (/expenses/new?gp=...). */
  gpDeepLink?: { trip: TripResolution; amount: string; usedFallback: boolean };
  currentUserId: string;
  homeCurrency: string;
  blobConfigured: boolean;
  scanConfigured: boolean;
  initialGroupId?: string;
  initialPersonId?: string;
  occasionSuggestions?: string[];
}) {
  const [people, setPeople] = useState(initialPeople);
  const [groups, setGroups] = useState(initialGroups);
  const [gpSource, setGpSource] = useState<string | undefined>(gpDeepLink?.trip.source);
  // Deep link: prefill straight away with the people who matched; the review card below lets the
  // user add the rest as ghosts. Nothing is saved until they submit the form themselves.
  const [scanned, setScanned] = useState<ExpenseFormInitial | undefined>(() =>
    gpDeepLink
      ? buildGpInitial({
          title: gpDeepLink.trip.title,
          date: gpDeepLink.trip.date,
          amount: gpDeepLink.amount,
          participantIds: gpDeepLink.trip.people.flatMap((p) => (p.personId ? [p.personId] : [])),
          groups: initialGroups,
          currentUserId,
          homeCurrency,
          preferredGroupId: initialGroupId,
        }).initial
      : undefined,
  );
  const [formKey, setFormKey] = useState(0);
  const [reviewOpen, setReviewOpen] = useState(
    Boolean(gpDeepLink && gpDeepLink.trip.people.some((p) => !p.personId)),
  );

  function handleGpApplied(applied: TripApplied, source: string) {
    if (applied.newPeople.length) {
      setPeople((prev) => [...prev, ...applied.newPeople.filter((n) => !prev.some((p) => p.id === n.id))]);
    }
    if (applied.newGroup) setGroups((prev) => [...prev, applied.newGroup!]);
    setGpSource(source);
    setScanned(applied.initial);
    setFormKey((k) => k + 1);
    setReviewOpen(false);
  }

  function handleScanned(receipt: ScannedReceipt) {
    const group = initialGroupId ? groups.find((g) => g.id === initialGroupId) : undefined;
    const participantIds = group ? group.memberIds : initialPersonId ? [currentUserId, initialPersonId] : [currentUserId];

    const items = receipt.items.map((item) => ({
      description: item.description,
      amount: item.amount,
      assignedPersonIds: participantIds,
    }));

    setScanned({
      description: receipt.merchant ?? "",
      amount: receipt.total,
      currency: receipt.currency || homeCurrency,
      date: receipt.date ?? new Date().toISOString().slice(0, 10),
      category: (guessCategory(receipt.merchant ?? "") ?? "OTHER") as Category,
      groupId: initialGroupId ?? null,
      participantIds,
      payers: [{ personId: currentUserId, amount: receipt.total }],
      splitType: "ITEMIZED",
      exactAmounts: {},
      percentages: {},
      shares: {},
      items,
      taxAmount: receipt.tax ?? "",
      tipAmount: receipt.tip ?? "",
      notes: "",
      occasion: receipt.merchant ?? "",
    });
    setFormKey((k) => k + 1);
  }

  return (
    <div className="flex flex-col gap-4">
      {(scanConfigured || gpConfigured) && (
        <div className="flex flex-wrap gap-2">
          {scanConfigured && <ReceiptScanButton onScanned={handleScanned} />}
          {gpConfigured && (
            <GpPullSheet
              groups={groups}
              people={people}
              currentUserId={currentUserId}
              homeCurrency={homeCurrency}
              preferredGroupId={initialGroupId}
              onApply={handleGpApplied}
            />
          )}
        </div>
      )}
      {gpDeepLink && reviewOpen && (
        <div className="rounded-lg border p-4" data-testid="gp-review">
          <h2 className="mb-1 text-sm font-medium">Review people from the Game Palace</h2>
          {gpDeepLink.usedFallback && (
            <p className="mb-2 text-xs text-muted-foreground">
              Couldn&apos;t reach the Game Palace for full details, so only the people in the link are shown.
            </p>
          )}
          <TripResolver
            trip={gpDeepLink.trip}
            amount={gpDeepLink.amount}
            groups={groups}
            people={people}
            currentUserId={currentUserId}
            homeCurrency={homeCurrency}
            preferredGroupId={initialGroupId}
            submitLabel="Update the form"
            onApply={(applied) => handleGpApplied(applied, gpDeepLink.trip.source)}
          />
        </div>
      )}
      <ExpenseForm
        key={formKey}
        people={people}
        groups={groups}
        currentUserId={currentUserId}
        homeCurrency={homeCurrency}
        blobConfigured={blobConfigured}
        initialGroupId={initialGroupId}
        initialPersonId={initialPersonId}
        initialExpense={scanned}
        gpSource={gpSource}
        occasionSuggestions={occasionSuggestions}
      />
    </div>
  );
}
