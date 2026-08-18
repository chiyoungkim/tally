"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Camera, Loader2 } from "lucide-react";
import type { ScannedReceipt } from "@/lib/receipt-scan";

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

export function ReceiptScanButton({ onScanned }: { onScanned: (receipt: ScannedReceipt) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [scanning, setScanning] = useState(false);

  async function handleFile(file: File) {
    if (!ACCEPTED_TYPES.includes(file.type)) {
      toast.error("Please choose a JPEG, PNG, GIF, or WebP photo.");
      return;
    }
    setScanning(true);
    try {
      const imageBase64 = await fileToBase64(file);
      const res = await fetch("/api/receipt-scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64, mediaType: file.type }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Couldn't read that receipt.");
        return;
      }
      onScanned(data as ScannedReceipt);
      toast.success("Receipt scanned — review the details below before saving.");
    } catch {
      toast.error("Couldn't read that receipt. Try again or enter it manually.");
    } finally {
      setScanning(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_TYPES.join(",")}
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFile(file);
        }}
      />
      <Button type="button" variant="outline" disabled={scanning} onClick={() => inputRef.current?.click()}>
        {scanning ? <Loader2 className="size-4 animate-spin" /> : <Camera className="size-4" />}
        {scanning ? "Reading receipt..." : "Scan a receipt"}
      </Button>
    </>
  );
}
