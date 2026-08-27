"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Loader2, RotateCw, Upload, AlertTriangle } from "lucide-react";
import { rescanReceiptAction, attachReceiptAction } from "@/app/(app)/add/receipt-actions";

const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

type Upload = { url: string; base64: string; mediaType: string; name: string };

async function uploadFile(file: File): Promise<Upload | { error: string }> {
  if (!ACCEPTED_TYPES.includes(file.type)) {
    return { error: "Please choose a JPEG, PNG, GIF, or WebP photo." };
  }
  const base64 = await fileToBase64(file);
  const res = await fetch(`/api/receipt-upload?filename=${encodeURIComponent(file.name)}`, {
    method: "POST",
    body: file,
  });
  const data = await res.json();
  if (!res.ok) return { error: data.error ?? "Couldn't upload that photo" };
  return { url: data.url, base64, mediaType: file.type, name: file.name };
}

export function ReceiptManager({
  expenseId,
  receiptUrl,
  pendingReceiptScan,
  receiptScanFailed,
  canAutoApplyScan,
  blobConfigured,
  scanConfigured,
  editHref,
}: {
  expenseId: string;
  receiptUrl: string | null;
  pendingReceiptScan: boolean;
  receiptScanFailed: boolean;
  canAutoApplyScan: boolean;
  blobConfigured: boolean;
  scanConfigured: boolean;
  editHref: string;
}) {
  const router = useRouter();
  const retryInputRef = useRef<HTMLInputElement>(null);
  const attachInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [pendingUpload, setPendingUpload] = useState<Upload | null>(null);
  const [alsoScan, setAlsoScan] = useState(false);

  async function handleRetry() {
    setBusy(true);
    try {
      const result = await rescanReceiptAction(expenseId);
      toast[result.ok ? "success" : "error"](result.message);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadAndRetry(file: File) {
    setBusy(true);
    try {
      const uploaded = await uploadFile(file);
      if ("error" in uploaded) {
        toast.error(uploaded.error);
        return;
      }
      const result = await rescanReceiptAction(expenseId, {
        url: uploaded.url,
        base64: uploaded.base64,
        mediaType: uploaded.mediaType,
      });
      toast[result.ok ? "success" : "error"](result.message);
      router.refresh();
    } catch {
      toast.error("Couldn't upload that photo. Check your connection and try again.");
    } finally {
      setBusy(false);
      if (retryInputRef.current) retryInputRef.current.value = "";
    }
  }

  async function handleAttachPicked(file: File) {
    setBusy(true);
    try {
      const uploaded = await uploadFile(file);
      if ("error" in uploaded) {
        toast.error(uploaded.error);
        return;
      }
      setPendingUpload(uploaded);
      setAlsoScan(false);
    } catch {
      toast.error("Couldn't upload that photo. Check your connection and try again.");
    } finally {
      setBusy(false);
      if (attachInputRef.current) attachInputRef.current.value = "";
    }
  }

  async function handleConfirmAttach() {
    if (!pendingUpload) return;
    setBusy(true);
    try {
      const result = alsoScan
        ? await rescanReceiptAction(expenseId, {
            url: pendingUpload.url,
            base64: pendingUpload.base64,
            mediaType: pendingUpload.mediaType,
          })
        : await attachReceiptAction(expenseId, pendingUpload.url);
      toast[result.ok ? "success" : "error"](result.message);
      setPendingUpload(null);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  if (pendingReceiptScan) {
    if (!receiptUrl) return null;
    return (
      <div className="mt-6">
        <h2 className="mb-2 text-sm font-medium text-muted-foreground">Receipt</h2>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={receiptUrl} alt="Receipt" className="max-w-sm rounded-md border opacity-60" />
      </div>
    );
  }

  return (
    <div className="mt-6">
      <h2 className="mb-2 text-sm font-medium text-muted-foreground">Receipt</h2>

      {receiptUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={receiptUrl} alt="Receipt" className="mb-3 max-w-sm rounded-md border" />
      )}

      {receiptScanFailed ? (
        <div className="flex flex-col gap-2">
          <p className="flex items-center gap-1.5 text-sm text-amber-600">
            <AlertTriangle className="size-4" />
            We couldn&apos;t read the total from this receipt.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={handleRetry}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <RotateCw className="size-4" />}
              Retry
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => retryInputRef.current?.click()}
            >
              <Upload className="size-4" />
              Upload a different photo
            </Button>
            <Link href={editHref} className="text-sm text-muted-foreground underline">
              Enter amount manually
            </Link>
          </div>
          <input
            ref={retryInputRef}
            type="file"
            accept={ACCEPTED_TYPES.join(",")}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleUploadAndRetry(file);
            }}
          />
        </div>
      ) : !blobConfigured ? (
        !receiptUrl && <p className="text-xs text-muted-foreground">Configure BLOB_READ_WRITE_TOKEN to attach receipts.</p>
      ) : pendingUpload ? (
        <div className="flex flex-col gap-2 rounded-md border p-3">
          <p className="text-sm">
            Ready to {receiptUrl ? "replace with" : "attach"} &quot;{pendingUpload.name}&quot;.
          </p>
          {canAutoApplyScan && scanConfigured && (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={alsoScan} onCheckedChange={(v) => setAlsoScan(v === true)} />
              Also read the amount from this receipt
            </label>
          )}
          <div className="flex gap-2">
            <Button type="button" size="sm" disabled={busy} onClick={handleConfirmAttach}>
              {busy ? "Saving..." : "Save"}
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setPendingUpload(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <>
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => attachInputRef.current?.click()}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
            {receiptUrl ? "Replace receipt" : "Attach receipt"}
          </Button>
          <input
            ref={attachInputRef}
            type="file"
            accept={ACCEPTED_TYPES.join(",")}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleAttachPicked(file);
            }}
          />
        </>
      )}
    </div>
  );
}
