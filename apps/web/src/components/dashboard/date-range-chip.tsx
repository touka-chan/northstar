"use client";

import { useState } from "react";
import { IconCalendar, IconChevronDown } from "@/components/ui/icons";
import { Menu } from "@/components/ui/menu";

const RANGES = [
  { label: "Today", value: "Dec 6, 2026" },
  { label: "Last 7 days", value: "Dec 1 – 6, 2026" },
  { label: "Last 30 days", value: "Nov 7 – Dec 6, 2026" },
  { label: "This quarter", value: "Oct 1 – Dec 31, 2026" },
];

export function DateRangeChip({ initial = "Dec 1 – 6, 2026" }: { initial?: string }) {
  const [value, setValue] = useState(initial);

  return (
    <Menu
      ariaLabel="Date range"
      align="right"
      trigger={
        <span className="flex h-10 items-center gap-2 rounded-xl border border-line bg-card px-3.5 text-[13px] font-bold transition-colors hover:bg-line-soft">
          <IconCalendar className="size-4 text-ink-3" />
          {value}
          <IconChevronDown className="size-3.5 text-ink-4" />
        </span>
      }
      items={RANGES.map((range) => ({
        label: range.label,
        onSelect: () => setValue(range.value),
      }))}
    />
  );
}
