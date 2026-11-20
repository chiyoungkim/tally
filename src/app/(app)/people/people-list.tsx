"use client";

import { useState } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { PersonAvatar } from "@/components/person-avatar";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/empty-state";
import { formatMoney } from "@/lib/money";
import { Search, Users, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { PersonSettingsMenu } from "./person-settings-menu";

type PersonRow = {
  id: string;
  name: string;
  email: string | null;
  isGhost: boolean;
  hasPassword: boolean;
  googleLinked: boolean;
  gamePalaceUserId: string | null;
  archivedAt: string | null;
  role: "ADMIN" | "MEMBER";
  venmoHandle: string | null;
  paypalHandle: string | null;
  netAmount: number; // positive = they owe you, negative = you owe them, 0 = settled
};

function PersonCard({
  person,
  homeCurrency,
  isAdmin,
  gpConfigured,
}: {
  person: PersonRow;
  homeCurrency: string;
  isAdmin: boolean;
  gpConfigured: boolean;
}) {
  const owesYou = person.netAmount > 0;
  const youOwe = person.netAmount < 0;

  return (
    <Card className="transition-colors hover:bg-muted/50">
      <CardContent className="flex items-center justify-between py-3">
        <Link href={`/people/${person.id}`} className="flex flex-1 items-center gap-3">
          <PersonAvatar id={person.id} name={person.name} />
          <div>
            <div className="font-medium">{person.name}</div>
            <div className="mt-0.5 flex gap-1">
              {person.role === "ADMIN" && <Badge variant="secondary">Admin</Badge>}
              {person.googleLinked && <Badge variant="secondary">Signs in with Google</Badge>}
              {person.isGhost && <Badge variant="secondary">Ghost</Badge>}
              {person.archivedAt && <Badge variant="secondary">Archived</Badge>}
            </div>
          </div>
        </Link>
        <Link href={`/people/${person.id}`} className="text-right">
          {person.netAmount === 0 ? (
            <span className="text-sm text-muted-foreground">settled up</span>
          ) : (
            <>
              <div className={owesYou ? "text-sm font-medium text-emerald-600" : "text-sm font-medium text-red-600"}>
                {formatMoney(Math.abs(person.netAmount), homeCurrency)}
              </div>
              <div className="text-xs text-muted-foreground">{owesYou ? "owes you" : youOwe ? "you owe" : ""}</div>
            </>
          )}
        </Link>
        {isAdmin && <PersonSettingsMenu person={person} gpConfigured={gpConfigured} />}
      </CardContent>
    </Card>
  );
}

export function PeopleList({
  people,
  homeCurrency,
  isAdmin,
  gpConfigured,
}: {
  people: PersonRow[];
  homeCurrency: string;
  isAdmin: boolean;
  gpConfigured: boolean;
}) {
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);

  const filtered = people.filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()));
  const active = filtered.filter((p) => !p.archivedAt);
  const archived = filtered.filter((p) => p.archivedAt);

  return (
    <div>
      {people.length > 5 && (
        <div className="relative mb-4">
          <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search people..."
            className="pl-8"
          />
        </div>
      )}

      <div className="flex flex-col gap-2">
        {people.length === 0 && (
          <EmptyState
            icon={Users}
            title="No one else yet"
            description="Add a person to start tracking balances."
          />
        )}
        {people.length > 0 && filtered.length === 0 && (
          <p className="text-sm text-muted-foreground">No one matches &ldquo;{query}&rdquo;.</p>
        )}
        {active.map((person) => (
          <PersonCard key={person.id} person={person} homeCurrency={homeCurrency} isAdmin={isAdmin} gpConfigured={gpConfigured} />
        ))}
      </div>

      {archived.length > 0 && (
        <div className="mt-4">
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ChevronDown className={cn("size-4 transition-transform", showArchived && "rotate-180")} />
            Archived ({archived.length})
          </button>
          {showArchived && (
            <div className="mt-2 flex flex-col gap-2">
              {archived.map((person) => (
                <PersonCard key={person.id} person={person} homeCurrency={homeCurrency} isAdmin={isAdmin} gpConfigured={gpConfigured} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
