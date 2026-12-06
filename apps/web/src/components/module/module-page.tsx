"use client";

import Link from "next/link";
import { useState } from "react";
import type { ModuleDef } from "@/lib/modules";
import { STAT_BUILDERS } from "@/lib/modules";
import { DataTable } from "./data-table";
import { ModuleIcon } from "./icon-map";
import { IconPlus } from "@/components/ui/icons";
import { Select } from "@/components/ui/field";
import { useScope } from "@/components/scope-provider";
import { cn } from "@/lib/utils";

export function ModulePage({ module }: { module: ModuleDef }) {
  const [filters, setFilters] = useState<Record<string, string>>({});
  const { inScope } = useScope();

  const scopedRows = module.scope
    ? module.rows.filter((row) => module.scope!.keys.some((key) => inScope(row.cells[key])))
    : module.rows;

  const rows = scopedRows.filter((row) =>
    Object.entries(filters).every(([key, value]) => !value || String(row.cells[key]) === value)
  );
  const stats = STAT_BUILDERS[module.path]?.(rows) ?? [];

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">
            <ModuleIcon name={module.icon} className="size-3.5" />
            {module.section ?? "Module"}
          </p>
          <h1 className="mt-1 text-[26px] font-extrabold leading-tight tracking-tight">{module.title}</h1>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">{module.description}</p>
        </div>
        {module.actionLabel ? (
          <Link href={`/${module.path}/new`} className="btn-primary">
            <IconPlus className="size-3.5" />
            {module.actionLabel}
          </Link>
        ) : null}
      </header>

      {stats.length ? (
        <section
          aria-label={`${module.title} summary`}
          className={cn(
            "grid gap-4 sm:grid-cols-2",
            stats.length >= 4 ? "xl:grid-cols-4" : stats.length === 3 ? "xl:grid-cols-3" : ""
          )}
        >
          {stats.map((entry) => (
            <article key={entry.label} className="card p-4">
              <p className="text-[12px] font-semibold text-ink-3">{entry.label}</p>
              <p
                className={cn(
                  "mt-1 text-[24px] font-extrabold leading-none tracking-tight",
                  entry.tone === "danger" && "text-danger",
                  entry.tone === "warning" && "text-warning",
                  entry.tone === "success" && "text-success"
                )}
              >
                {entry.value}
              </p>
              {entry.hint ? <p className="mt-1.5 text-[11px] font-medium text-ink-4">{entry.hint}</p> : null}
            </article>
          ))}
        </section>
      ) : null}

      {module.filters?.length ? (
        <div className="flex flex-wrap items-center gap-2">
          {module.filters.map((filter) => (
            <label key={filter.key} className="flex items-center gap-1.5 text-[11.5px] font-bold text-ink-3">
              {filter.label}
              <span className="w-40">
                <Select
                  value={filters[filter.key] ?? ""}
                  onChange={(event) =>
                    setFilters((current) => ({ ...current, [filter.key]: event.target.value }))
                  }
                  className="h-9 text-[12px] font-semibold"
                  aria-label={`Filter by ${filter.label}`}
                >
                  <option value="">All</option>
                  {filter.options.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </Select>
              </span>
            </label>
          ))}
        </div>
      ) : null}

      <section className="card overflow-hidden">
        <DataTable
          columns={module.columns}
          rows={rows}
          linkBase={`/${module.path}`}
          searchPlaceholder={`Search ${module.title.toLowerCase()}`}
          emptyTitle={`No ${module.title.toLowerCase()} found`}
          emptyDescription="Adjust the filters or search term, or create a new record."
        />
      </section>

      <p className="text-center text-[11px] font-medium text-ink-4">
        Northstar ERP · synthetic demo data · Asia/Manila (UTC+8)
      </p>
    </main>
  );
}
