"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { readDismissedAt, shouldShowGoogleBanner, writeDismissedAt } from "@/lib/google-banner";

/** `eligible` is decided on the server: has a password, no Google linked, Google configured. */
export function GoogleLinkBanner({ eligible }: { eligible: boolean }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    // localStorage only exists in the browser, so visibility is decided after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setShow(shouldShowGoogleBanner({ eligible, dismissedAt: readDismissedAt(), now: Date.now() }));
  }, [eligible]);

  if (!show) return null;

  return (
    <div
      role="region"
      aria-label="Link Google account"
      className="flex items-center justify-between gap-3 border-b bg-muted px-4 py-2 text-sm"
    >
      <p>
        Switch to Google sign-in &mdash;{" "}
        <Link href="/account" className="font-medium underline underline-offset-2">
          link your Google account
        </Link>{" "}
        (your password will be retired)
      </p>
      <button
        type="button"
        aria-label="Dismiss"
        className="shrink-0 rounded p-1 text-muted-foreground hover:bg-background hover:text-foreground"
        onClick={() => {
          writeDismissedAt(Date.now());
          setShow(false);
        }}
      >
        <X className="size-4" />
      </button>
    </div>
  );
}
