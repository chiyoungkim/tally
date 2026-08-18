"use client";

import { useState } from "react";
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
  people,
  groups,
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
  currentUserId: string;
  homeCurrency: string;
  blobConfigured: boolean;
  scanConfigured: boolean;
  initialGroupId?: string;
  initialPersonId?: string;
  occasionSuggestions?: string[];
}) {
  const [scanned, setScanned] = useState<ExpenseFormInitial | undefined>(undefined);
  const [formKey, setFormKey] = useState(0);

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
      {scanConfigured && (
        <div>
          <ReceiptScanButton onScanned={handleScanned} />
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
        occasionSuggestions={occasionSuggestions}
      />
    </div>
  );
}
