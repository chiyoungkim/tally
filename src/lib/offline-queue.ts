"use client";

const DB_NAME = "tally-offline";
const STORE_NAME = "queued-expenses";
const DB_VERSION = 1;

export type QueuedExpense = {
  id: string;
  amount: string;
  description: string;
  targetType: "person" | "group";
  targetId: string;
  category: string;
  splitType?: "EQUAL" | "EXACT" | "PERCENTAGE" | "SHARES";
  splitValues?: Record<string, string>;
  participantIds?: string[];
  queuedAt: string;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function queueExpense(entry: Omit<QueuedExpense, "id" | "queuedAt">): Promise<void> {
  const db = await openDb();
  const record: QueuedExpense = {
    ...entry,
    id: crypto.randomUUID(),
    queuedAt: new Date().toISOString(),
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).add(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getQueuedExpenses(): Promise<QueuedExpense[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve(req.result as QueuedExpense[]);
    req.onerror = () => reject(req.error);
  });
}

export async function removeQueuedExpense(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Pushes every queued expense to the server; removes each on success, leaves failures queued. */
export async function syncQueuedExpenses(): Promise<{ synced: number; failed: number }> {
  const queued = await getQueuedExpenses();
  let synced = 0;
  let failed = 0;

  for (const entry of queued) {
    try {
      const res = await fetch("/api/expenses/quick-add", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: entry.amount,
          description: entry.description,
          targetType: entry.targetType,
          targetId: entry.targetId,
          category: entry.category,
          splitType: entry.splitType,
          splitValues: entry.splitValues,
          participantIds: entry.participantIds,
        }),
      });
      if (res.ok) {
        await removeQueuedExpense(entry.id);
        synced++;
      } else {
        failed++;
      }
    } catch {
      failed++;
      break; // still offline, no point trying the rest
    }
  }

  return { synced, failed };
}
