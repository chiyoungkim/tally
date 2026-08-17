"use client";

import { useActionState, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Settings2 } from "lucide-react";
import { setGroupDefaultSplitAction } from "./actions";

type Member = { id: string; name: string };
type SplitType = "EQUAL" | "PERCENTAGE" | "SHARES";

export function DefaultSplitDialog({
  groupId,
  members,
  currentSplitType,
  currentValues,
}: {
  groupId: string;
  members: Member[];
  currentSplitType: SplitType;
  currentValues: Record<string, string>;
}) {
  const [open, setOpen] = useState(false);
  const [splitType, setSplitType] = useState<SplitType>(currentSplitType);
  const [values, setValues] = useState<Record<string, string>>(currentValues);
  const [error, formAction, pending] = useActionState(async (_: string | undefined, fd: FormData) => {
    const result = await setGroupDefaultSplitAction(_, fd);
    if (!result) setOpen(false);
    return result;
  }, undefined);

  function buildPayload() {
    return { groupId, splitType, values: splitType === "EQUAL" ? undefined : values };
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" variant="outline" />}>
        <Settings2 className="size-4" />
        Default split
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Default split for this group</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          New expenses in this group start with this split instead of equal. You can still change it per expense.
        </p>
        <form
          action={formAction}
          onSubmit={(e) => {
            const form = e.currentTarget;
            const payloadInput = form.elements.namedItem("payload") as HTMLInputElement;
            payloadInput.value = JSON.stringify(buildPayload());
          }}
          className="flex flex-col gap-4"
        >
          <input type="hidden" name="payload" />

          <Tabs value={splitType} onValueChange={(v) => v && setSplitType(v as SplitType)}>
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="EQUAL">Equal</TabsTrigger>
              <TabsTrigger value="PERCENTAGE">%</TabsTrigger>
              <TabsTrigger value="SHARES">Shares</TabsTrigger>
            </TabsList>

            <TabsContent value="EQUAL" className="mt-3">
              <p className="text-sm text-muted-foreground">No saved rule &mdash; expenses split evenly.</p>
            </TabsContent>

            <TabsContent value="PERCENTAGE" className="mt-3 flex flex-col gap-2">
              {members.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-2">
                  <span className="text-sm">{m.name}</span>
                  <div className="flex items-center gap-1">
                    <Input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      className="w-24"
                      value={values[m.id] ?? ""}
                      onChange={(e) => setValues((prev) => ({ ...prev, [m.id]: e.target.value }))}
                    />
                    <span className="text-sm text-muted-foreground">%</span>
                  </div>
                </div>
              ))}
            </TabsContent>

            <TabsContent value="SHARES" className="mt-3 flex flex-col gap-2">
              {members.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-2">
                  <span className="text-sm">{m.name}</span>
                  <Input
                    type="number"
                    inputMode="numeric"
                    step="1"
                    className="w-24"
                    value={values[m.id] ?? ""}
                    onChange={(e) => setValues((prev) => ({ ...prev, [m.id]: e.target.value }))}
                  />
                </div>
              ))}
            </TabsContent>
          </Tabs>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
