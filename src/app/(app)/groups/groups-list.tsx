"use client";

import { useState } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/empty-state";
import { formatMoney } from "@/lib/money";
import { Search, UsersRound, Archive } from "lucide-react";
import { UnarchiveButton } from "./unarchive-button";

type GroupRow = {
  id: string;
  name: string;
  memberCount: number;
  yourNet: number;
};

export function GroupsList({
  groups,
  homeCurrency,
  isArchivedView,
}: {
  groups: GroupRow[];
  homeCurrency: string;
  isArchivedView: boolean;
}) {
  const [query, setQuery] = useState("");

  const filtered = groups.filter((g) => g.name.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div>
      {groups.length > 5 && (
        <div className="relative mb-4">
          <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search groups..."
            className="pl-8"
          />
        </div>
      )}

      <div className="flex flex-col gap-2">
        {groups.length === 0 && isArchivedView && (
          <EmptyState icon={Archive} title="No archived groups" />
        )}
        {groups.length === 0 && !isArchivedView && (
          <EmptyState
            icon={UsersRound}
            title="No groups yet"
            description="Create one to split expenses together."
          />
        )}
        {groups.length > 0 && filtered.length === 0 && (
          <p className="text-sm text-muted-foreground">No groups match &ldquo;{query}&rdquo;.</p>
        )}
        {filtered.map((group) => {
          const owesYou = group.yourNet > 0;
          const youOwe = group.yourNet < 0;
          return (
            <Card key={group.id} className="transition-colors hover:bg-muted/50">
              <CardContent className="flex items-center justify-between py-3">
                <Link href={`/groups/${group.id}`} className="flex-1">
                  <div className="font-medium">{group.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {group.memberCount} member{group.memberCount === 1 ? "" : "s"}
                  </div>
                </Link>
                {isArchivedView ? (
                  <UnarchiveButton groupId={group.id} />
                ) : (
                  <Link href={`/groups/${group.id}`} className="text-right">
                    {group.yourNet === 0 ? (
                      <span className="text-sm text-muted-foreground">settled up</span>
                    ) : (
                      <>
                        <div className={owesYou ? "text-sm font-medium text-emerald-600" : "text-sm font-medium text-red-600"}>
                          {formatMoney(Math.abs(group.yourNet), homeCurrency)}
                        </div>
                        <div className="text-xs text-muted-foreground">{owesYou ? "you are owed" : youOwe ? "you owe" : ""}</div>
                      </>
                    )}
                  </Link>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
