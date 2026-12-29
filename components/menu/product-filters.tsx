"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Input, Select } from "@/components/ui/input";

export type FilterCategory = { id: string; name: string };

/**
 * Product search and category filter that update the URL (and the server
 * filtered list) automatically while typing, without a submit button.
 */
export function ProductFilters({
  categories,
  initialQuery,
  initialCategory,
}: {
  categories: FilterCategory[];
  initialQuery: string;
  initialCategory: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState(initialCategory);

  // Remember the last URL values we received so external changes (back/forward,
  // redirect after an action) update the fields without resetting typing.
  const lastPushed = useRef(
    JSON.stringify([initialQuery.trim(), initialCategory]),
  );

  useEffect(() => {
    const propKey = JSON.stringify([initialQuery.trim(), initialCategory]);
    if (propKey === lastPushed.current) return;
    lastPushed.current = propKey;
    setQuery(initialQuery);
    setCategory(initialCategory);
  }, [initialQuery, initialCategory]);

  useEffect(() => {
    const nextKey = JSON.stringify([query.trim(), category]);
    if (nextKey === lastPushed.current) return;

    const timer = setTimeout(() => {
      lastPushed.current = nextKey;
      const params = new URLSearchParams();
      const trimmed = query.trim();
      if (trimmed) params.set("q", trimmed);
      if (category) params.set("kategori", category);
      const search = params.toString();
      router.replace(search ? `/menu?${search}` : "/menu", { scroll: false });
    }, 300);

    return () => clearTimeout(timer);
  }, [query, category, router]);

  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <div className="relative flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ios-gray" />
        <Input
          type="search"
          name="q"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Cari nama produk…"
          aria-label="Cari produk"
          autoComplete="off"
          className="pl-10"
        />
      </div>
      <Select
        name="kategori"
        value={category}
        onChange={(event) => setCategory(event.target.value)}
        aria-label="Filter kategori"
        className="sm:w-[180px]"
      >
        <option value="">Semua kategori</option>
        {categories.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </Select>
    </div>
  );
}
