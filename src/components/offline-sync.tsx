"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { syncQueuedExpenses, getQueuedExpenses } from "@/lib/offline-queue";

export function OfflineSync() {
  const router = useRouter();

  useEffect(() => {
    async function trySync() {
      const queued = await getQueuedExpenses();
      if (queued.length === 0) return;

      const { synced, failed } = await syncQueuedExpenses();
      if (synced > 0) {
        toast.success(`Synced ${synced} offline expense${synced === 1 ? "" : "s"}`);
        router.refresh();
      }
      if (failed > 0 && navigator.onLine) {
        toast.error(`${failed} offline expense${failed === 1 ? "" : "s"} failed to sync`);
      }
    }

    trySync();
    window.addEventListener("online", trySync);
    return () => window.removeEventListener("online", trySync);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}
