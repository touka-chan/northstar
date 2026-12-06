"use client";

import { useState } from "react";
import type { ModuleDef } from "@/lib/modules";
import { Button } from "@/components/ui/button";
import { useSession } from "@/components/session-provider";
import { DataTable } from "./data-table";
import { cn } from "@/lib/utils";

export function ReportPage({ module }: { module: ModuleDef }) {
  const [range, setRange] = useState("This month");
  const { can } = useSession();
  const stats = module.reportStats ?? [];

  return (
    <main id="main" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">{module.title}</h1>
          <p className="mt-1 text-[12.5px] font-medium text-ink-3">{module.description}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Date range">
          {["Today", "This week", "This month", "This quarter"].map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={range === option}
              onClick={() => setRange(option)}
              className={cn(
                "h-8 rounded-lg px-2.5 text-[11.5px] font-bold transition-colors",
                range === option
                  ? "bg-primary text-on-primary"
                  : "border border-line bg-card text-ink-2 hover:bg-line-soft"
              )}
            >
              {option}
            </button>
          ))}
          <Button
            variant="secondary"
            size="sm"
            disabled={!can("report.export")}
            title={can("report.export") ? "Download the current report as CSV" : "Your role cannot export reports"}
            onClick={() => {
              const header = module.columns.map((column) => column.label).join(",");
              const lines = module.rows.map((row) =>
                module.columns.map((column) => `"${String(row.cells[column.key] ?? "")}"`).join(",")
              );
              const blob = new Blob([[header, ...lines].join("\n")], { type: "text/csv" });
              const url = URL.createObjectURL(blob);
              const link = document.createElement("a");
              link.href = url;
              link.download = `${module.path.split("/").join("-")}.csv`;
              link.click();
              URL.revokeObjectURL(url);
            }}
          >
            Export CSV
          </Button>
        </div>
      </header>

      <section aria-label="Summary figures" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {stats.map((stat) => (
          <article key={stat.label} className="card p-5">
            <p className="text-[12.5px] font-semibold text-ink-3">{stat.label}</p>
            <p className="mt-2 text-[26px] font-extrabold leading-none tracking-tight">{stat.value}</p>
            {stat.delta ? (
              <p
                className={cn(
                  "mt-2 inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold",
                  stat.tone === "danger" ? "bg-danger-soft text-danger" : "bg-success-soft text-success"
                )}
              >
                {stat.delta}
              </p>
            ) : null}
          </article>
        ))}
      </section>

      <section className="card overflow-hidden" aria-label="Report details">
        <DataTable columns={module.columns} rows={module.rows} searchPlaceholder={`Search ${module.title.toLowerCase()}`} />
      </section>
    </main>
  );
}
