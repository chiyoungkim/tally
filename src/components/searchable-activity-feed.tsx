"use client";

import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Search } from "lucide-react";

/**
 * Wraps a server-rendered ActivityFeed and filters its rows client-side by
 * toggling visibility, rather than re-rendering with filtered data --
 * ActivityFeed's items carry Decimal fields that can't cross the
 * server/client boundary, so filtering happens over the DOM instead.
 */
export function SearchableActivityFeed({ children }: { children: React.ReactNode }) {
  const [query, setQuery] = useState("");
  const [hasRows, setHasRows] = useState(false);
  const [visibleCount, setVisibleCount] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const rows = containerRef.current?.querySelectorAll("[data-search-text]") ?? [];
    setHasRows(rows.length > 0);
  }, []);

  function onQueryChange(value: string) {
    setQuery(value);
    const rows = containerRef.current?.querySelectorAll<HTMLElement>("[data-search-text]") ?? [];
    const needle = value.trim().toLowerCase();
    let visible = 0;
    rows.forEach((row) => {
      const matches = !needle || (row.dataset.searchText ?? "").includes(needle);
      row.style.display = matches ? "" : "none";
      if (matches) visible++;
    });
    setVisibleCount(needle ? visible : null);
  }

  return (
    <div>
      {hasRows && (
        <div className="relative mb-3">
          <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Search activity..."
            className="pl-8"
          />
        </div>
      )}
      <div ref={containerRef}>{children}</div>
      {visibleCount === 0 && (
        <p className="py-2 text-sm text-muted-foreground">No activity matches &ldquo;{query}&rdquo;.</p>
      )}
    </div>
  );
}
