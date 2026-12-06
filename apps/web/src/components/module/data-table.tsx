"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { formatInt, formatPHP } from "@/lib/format";
import type { Column, ModuleRow } from "@/lib/modules";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/ui/empty-state";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  IconChevronDown,
  IconChevronUp,
  IconChevronsUpDown,
  IconSearch,
  IconBox,
} from "@/components/ui/icons";

function renderValue(row: ModuleRow, column: Column) {
  const value = row.cells[column.key];
  if (value === undefined || value === "") return "—";
  if (column.kind === "money") return formatPHP(Number(value));
  if (column.kind === "number") return formatInt(Number(value));
  if (column.kind === "status") return <StatusBadge status={String(value)} size="sm" />;
  return String(value);
}

export function DataTable({
  columns,
  rows,
  linkBase,
  searchPlaceholder = "Search records",
  pageSize = 8,
  emptyTitle = "No records found",
  emptyDescription = "Try a different search or clear the filters.",
}: {
  columns: Column[];
  rows: ModuleRow[];
  linkBase?: string;
  searchPlaceholder?: string;
  pageSize?: number;
  emptyTitle?: string;
  emptyDescription?: string;
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" }>({
    key: columns[0]?.key ?? "",
    dir: "asc",
  });
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((row) =>
      Object.values(row.cells).join(" ").toLowerCase().includes(needle)
    );
  }, [query, rows]);

  const sorted = useMemo(() => {
    const direction = sort.dir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const av = a.cells[sort.key];
      const bv = b.cells[sort.key];
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * direction;
      return String(av ?? "").localeCompare(String(bv ?? "")) * direction;
    });
  }, [filtered, sort]);

  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const visible = sorted.slice((safePage - 1) * pageSize, safePage * pageSize);

  function toggleSort(key: string) {
    setPage(1);
    setSort((current) =>
      current.key === key
        ? { key, dir: current.dir === "asc" ? "desc" : "asc" }
        : { key, dir: "asc" }
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-4 py-3">
        <div className="relative">
          <IconSearch className="pointer-events-none absolute left-2.5 top-2.5 size-[15px] text-ink-4" />
          <input
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="h-9 w-full min-w-52 rounded-[10px] border border-line bg-app/60 pl-8 pr-3 text-[12.5px] font-semibold placeholder:font-medium placeholder:text-ink-4 focus:bg-card sm:w-64"
          />
        </div>
        <p className="text-[11.5px] font-medium text-ink-3">
          <b className="text-ink-2">{filtered.length}</b> record{filtered.length === 1 ? "" : "s"}
        </p>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={<IconBox className="size-5" />}
          title={emptyTitle}
          description={emptyDescription}
        />
      ) : (
        <>
          <div className="no-scrollbar overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse">
              <caption className="sr-only">Records table</caption>
              <thead>
                <tr>
                  {columns.map((column) => {
                    const active = sort.key === column.key;
                    const SortIcon = !active
                      ? IconChevronsUpDown
                      : sort.dir === "asc"
                        ? IconChevronUp
                        : IconChevronDown;
                    return (
                      <th
                        key={column.key}
                        scope="col"
                        aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                        className={cn(
                          "border-y border-line-soft bg-app/50 px-3 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[0.04em] text-ink-3",
                          column.numeric && "text-right"
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => toggleSort(column.key)}
                          aria-label={`Sort by ${column.label}`}
                          className={cn(
                            "inline-flex items-center gap-1 whitespace-nowrap transition-colors hover:text-ink",
                            active && "text-primary"
                          )}
                        >
                          {column.label}
                          <SortIcon className="size-3" />
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <tr key={row.id} className="transition-colors hover:bg-line-soft/50">
                    {columns.map((column, index) => (
                      <td
                        key={column.key}
                        className={cn(
                          "border-b border-line-soft px-3 py-2.5 text-[12px] font-semibold last:border-b-0",
                          column.numeric && "text-right font-extrabold",
                          column.kind === "status" && "font-normal"
                        )}
                      >
                        {index === 0 && linkBase && column.kind !== "status" ? (
                          <Link
                            href={`${linkBase}/${row.id}`}
                            className="whitespace-nowrap font-bold hover:text-primary"
                          >
                            {renderValue(row, column)}
                          </Link>
                        ) : (
                          renderValue(row, column)
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={safePage}
            pageCount={pageCount}
            total={sorted.length}
            pageSize={pageSize}
            onChange={setPage}
          />
        </>
      )}
    </div>
  );
}
