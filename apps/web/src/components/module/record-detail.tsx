"use client";

import Link from "next/link";
import type { ModuleDef, ModuleRow } from "@/lib/modules";
import { formatInt, formatPHP } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { IconArrowLeft } from "@/components/ui/icons";
import { ModuleIcon } from "./icon-map";

function display(row: ModuleRow, key: string, kind?: string): string {
  const value = row.cells[key];
  if (value === undefined || value === "") return "—";
  if (kind === "money") return formatPHP(Number(value));
  if (kind === "number") return formatInt(Number(value));
  return String(value);
}

export function RecordDetail({ module, row }: { module: ModuleDef; row: ModuleRow }) {
  const { toast } = useToast();
  const titleColumn = module.columns[0];
  const statusColumn = module.columns.find((column) => column.kind === "status");
  const status = statusColumn ? String(row.cells[statusColumn.key]) : undefined;

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link
            href={`/${module.path}`}
            className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-3 transition-colors hover:text-ink"
          >
            <IconArrowLeft className="size-3.5" />
            Back to {module.title}
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">
              {titleColumn ? display(row, titleColumn.key, titleColumn.kind) : module.singular}
            </h1>
            {status ? <StatusBadge status={status} /> : null}
          </div>
          <p className="mt-1 flex items-center gap-1.5 text-[12.5px] font-medium text-ink-3">
            <ModuleIcon name={module.icon} className="size-3.5" />
            {module.singular} · {row.id}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            onClick={() =>
              toast({
                title: `${module.singular} exported`,
                description: "Demo only: CSV export will be wired to the API.",
              })
            }
          >
            Export
          </Button>
          <Link href={`/${module.path}/${row.id}/edit`} className="btn-primary">
            Edit {module.singular}
          </Link>
        </div>
      </header>

      <div className="grid gap-4 xl:grid-cols-3">
        <section className="card p-5 xl:col-span-2" aria-label="Record details">
          <h2 className="text-[16px] font-extrabold tracking-tight">Details</h2>
          <dl className="mt-3 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
            {module.columns.map((column) => (
              <div key={column.key} className="flex items-start justify-between gap-3 border-b border-line-soft py-2.5 last:border-b-0">
                <dt className="text-[12px] font-semibold text-ink-3">{column.label}</dt>
                <dd className="text-right text-[12.5px] font-bold">
                  {column.kind === "status" ? (
                    <StatusBadge status={String(row.cells[column.key] ?? "—")} size="sm" />
                  ) : (
                    display(row, column.key, column.kind)
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <div className="flex flex-col gap-4">
          <section className="card p-5" aria-label="Activity">
            <h2 className="text-[16px] font-extrabold tracking-tight">Activity</h2>
            <ol className="mt-3 flex flex-col gap-3">
              {[
                { time: "Today · 09:42", text: "Approved by Ana Alvarez" },
                { time: "Today · 09:18", text: "Submitted for approval" },
                { time: "Yesterday · 16:12", text: "Created by M. Santos" },
              ].map((entry) => (
                <li key={entry.time} className="flex gap-2.5">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                  <span>
                    <span className="block text-[12px] font-semibold">{entry.text}</span>
                    <span className="block text-[11px] font-medium text-ink-3">{entry.time}</span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
          <section className="card p-5" aria-label="Danger zone">
            <h2 className="text-[16px] font-extrabold tracking-tight">Record actions</h2>
            <p className="mt-1 text-[12px] font-medium leading-relaxed text-ink-3">
              Archived records stay visible in history. Posted transactions are corrected by reversal, never edited.
            </p>
            <Button
              variant="danger"
              size="sm"
              className="mt-3"
              onClick={() =>
                toast({
                  title: "Archive requested",
                  description: "Demo only: no record was changed.",
                  tone: "info",
                })
              }
            >
              Archive record
            </Button>
          </section>
        </div>
      </div>
    </main>
  );
}
