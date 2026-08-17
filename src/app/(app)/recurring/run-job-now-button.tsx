"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { RefreshCw } from "lucide-react";
import { runRecurringJobNowAction } from "./actions";

export function RunJobNowButton() {
  const [pending, startTransition] = useTransition();

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() => startTransition(() => runRecurringJobNowAction())}
      title="Normally runs automatically once a day via cron"
    >
      <RefreshCw className="size-4" />
      {pending ? "Running..." : "Run now"}
    </Button>
  );
}
