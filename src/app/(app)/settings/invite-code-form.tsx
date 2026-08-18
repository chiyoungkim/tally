"use client";

import { useActionState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { updateInviteCodeAction } from "./actions";

function randomCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no ambiguous chars
  let code = "";
  for (let i = 0; i < 8; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  return code;
}

export function InviteCodeForm({ currentCode }: { currentCode: string | null }) {
  const [error, formAction, pending] = useActionState(updateInviteCodeAction, undefined);
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <form action={formAction} className="flex items-start gap-2">
      <div className="flex flex-col gap-1">
        <Input
          ref={inputRef}
          name="inviteCode"
          defaultValue={currentCode ?? ""}
          placeholder="Not set (registration closed)"
          className="w-48"
        />
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          if (inputRef.current) inputRef.current.value = randomCode();
        }}
      >
        Generate
      </Button>
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "Saving..." : "Save"}
      </Button>
    </form>
  );
}
