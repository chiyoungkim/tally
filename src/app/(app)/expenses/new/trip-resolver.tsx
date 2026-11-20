"use client";

import { useMemo, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { buildGpInitial, planGroup, type GroupLite, type GroupPlan } from "@/lib/game-palace/prefill";
import type { TripResolution } from "@/lib/game-palace/resolve";
import type { ExpenseFormInitial } from "./expense-form";
import { addGpGhostAction, createGroupForTripAction } from "./gp-actions";

type Decision = "ghost" | "skip";
export type TripApplied = {
  initial: ExpenseFormInitial;
  plan: GroupPlan;
  newPeople: { id: string; name: string }[];
  newGroup?: GroupLite;
};

/**
 * Shows who the trip's people are in Tally: matched people, plus per-person "Add as ghost" / "Skip"
 * for the unmatched, then fills the expense form. If the final people aren't all in one group it
 * offers to create one. Nothing is saved as an expense here.
 */
export function TripResolver({
  trip,
  amount,
  groups,
  people,
  currentUserId,
  homeCurrency,
  preferredGroupId,
  onApply,
  submitLabel = "Use these people",
}: {
  trip: TripResolution;
  amount?: string;
  groups: GroupLite[];
  people: { id: string; name: string }[];
  currentUserId: string;
  homeCurrency: string;
  preferredGroupId?: string | null;
  onApply: (applied: TripApplied) => void;
  submitLabel?: string;
}) {
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [needsGroup, setNeedsGroup] = useState<{ memberIds: string[]; newPeople: { id: string; name: string }[] } | null>(null);
  const [groupName, setGroupName] = useState(trip.title);

  const nameOf = useMemo(() => new Map(people.map((p) => [p.id, p.name])), [people]);
  const matched = trip.people.filter((p) => p.personId);
  const unmatched = trip.people.filter((p) => !p.personId);

  function finish(
    participantIds: string[],
    newPeople: { id: string; name: string }[],
    groupList: GroupLite[],
    newGroup?: GroupLite,
  ) {
    const { initial, plan } = buildGpInitial({
      title: trip.title,
      date: trip.date,
      amount,
      participantIds,
      groups: groupList,
      currentUserId,
      homeCurrency,
      preferredGroupId,
    });
    onApply({ initial, plan, newPeople, newGroup });
  }

  function apply() {
    setError(null);
    startTransition(async () => {
      const newPeople: { id: string; name: string }[] = [];
      for (const p of unmatched) {
        if (decisions[p.key] !== "ghost") continue;
        const r = await addGpGhostAction({ gpUserId: p.gpUserId, name: p.name });
        if (!r.ok) {
          setError(r.message);
          return;
        }
        newPeople.push(r.person);
      }
      const participantIds = [...matched.map((p) => p.personId!), ...newPeople.map((p) => p.id)];
      const everyone = [currentUserId, ...participantIds.filter((id) => id !== currentUserId)];
      const plan = planGroup(everyone, groups, preferredGroupId);
      if (plan.kind === "needs_group") {
        setNeedsGroup({ memberIds: everyone, newPeople });
        return;
      }
      finish(participantIds, newPeople, groups);
    });
  }

  function createGroup() {
    if (!needsGroup) return;
    setError(null);
    startTransition(async () => {
      const r = await createGroupForTripAction({ name: groupName, memberIds: needsGroup.memberIds });
      if (!r.ok) {
        setError(r.message);
        return;
      }
      const g: GroupLite = {
        id: r.groupId,
        name: groupName.trim(),
        memberIds: needsGroup.memberIds,
        defaultSplitType: "EQUAL",
        defaultSplitValues: {},
      };
      finish(needsGroup.memberIds, needsGroup.newPeople, [...groups, g], g);
      setNeedsGroup(null);
    });
  }

  return (
    <div className="flex flex-col gap-4" data-testid="trip-resolver">
      <div>
        <div className="font-medium">{trip.title}</div>
        <div className="text-sm text-muted-foreground">
          {trip.date ?? "Date unknown"}
          {trip.place ? ` · ${trip.place}` : ""}
        </div>
      </div>

      <div>
        <div className="mb-1 text-xs font-medium text-muted-foreground">In Tally ({matched.length})</div>
        <ul className="flex flex-col gap-1">
          {matched.map((p) => (
            <li key={p.key} className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
              <span>{p.personId === currentUserId ? "You" : (nameOf.get(p.personId!) ?? p.name)}</span>
              <Badge variant="secondary">{p.matchedBy === "email" ? "matched by email" : "linked"}</Badge>
            </li>
          ))}
          {matched.length === 0 && <li className="text-sm text-muted-foreground">No one matched yet.</li>}
        </ul>
      </div>

      {unmatched.length > 0 && (
        <div>
          <div className="mb-1 text-xs font-medium text-muted-foreground">Not in Tally yet ({unmatched.length})</div>
          <ul className="flex flex-col gap-1">
            {unmatched.map((p) => {
              const d = decisions[p.key] ?? "skip";
              return (
                <li key={p.key} className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
                  <span className="min-w-0 break-words">{p.name}</span>
                  <span className="flex shrink-0 gap-1">
                    <Button
                      type="button"
                      size="xs"
                      variant={d === "ghost" ? "default" : "outline"}
                      onClick={() => setDecisions((x) => ({ ...x, [p.key]: "ghost" }))}
                    >
                      Add as ghost
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant={d === "skip" ? "default" : "outline"}
                      onClick={() => setDecisions((x) => ({ ...x, [p.key]: "skip" }))}
                    >
                      Skip
                    </Button>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {needsGroup && (
        <div className="flex flex-col gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <p>
            These {needsGroup.memberIds.length} people aren&apos;t all in one of your groups, and an expense needs a
            group (or exactly two people). Create a group with them?
          </p>
          <Input value={groupName} onChange={(e) => setGroupName(e.target.value)} aria-label="Group name" />
          <div className="flex gap-2">
            <Button type="button" size="sm" disabled={pending || !groupName.trim()} onClick={createGroup}>
              Create group and continue
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => {
                finish(needsGroup.memberIds.filter((id) => id !== currentUserId), needsGroup.newPeople, groups);
                setNeedsGroup(null);
              }}
            >
              Continue without a group
            </Button>
          </div>
        </div>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}
      {!needsGroup && (
        <Button type="button" onClick={apply} disabled={pending} className="self-start">
          {pending ? "Working..." : submitLabel}
        </Button>
      )}
    </div>
  );
}
