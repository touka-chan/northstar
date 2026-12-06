"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface MenuItem {
  label: string;
  href?: string;
  onSelect?: () => void;
  icon?: ReactNode;
  tone?: "default" | "danger";
  disabled?: boolean;
}

export function Menu({
  trigger,
  items,
  align = "right",
  openUp = false,
  ariaLabel,
  className,
  menuClassName,
}: {
  trigger: ReactNode;
  items: MenuItem[];
  align?: "left" | "right";
  openUp?: boolean;
  ariaLabel: string;
  className?: string;
  menuClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={ref} className={cn("relative", className)}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((value) => !value)}
        className="block w-full text-left"
      >
        {trigger}
      </button>
      {open ? (
        <div
          role="menu"
          aria-label={ariaLabel}
          className={cn(
            "absolute z-30 min-w-44 overflow-hidden rounded-xl border border-line bg-card py-1 shadow-[0_8px_24px_rgba(23,24,28,0.12)]",
            openUp ? "bottom-full mb-1.5" : "top-full mt-1.5",
            align === "right" ? "right-0" : "left-0",
            menuClassName
          )}
        >
          {items.map((item) => {
            const classes = cn(
              "flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] font-semibold transition-colors",
              item.disabled
                ? "cursor-not-allowed text-ink-4"
                : item.tone === "danger"
                  ? "text-danger hover:bg-danger-soft"
                  : "text-ink-2 hover:bg-line-soft hover:text-ink"
            );
            if (item.href && !item.disabled) {
              return (
                <Link
                  key={item.label}
                  role="menuitem"
                  href={item.href}
                  className={classes}
                  onClick={() => {
                    setOpen(false);
                    item.onSelect?.();
                  }}
                >
                  {item.icon}
                  {item.label}
                </Link>
              );
            }
            return (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                className={classes}
                onClick={() => {
                  if (item.disabled) return;
                  setOpen(false);
                  item.onSelect?.();
                }}
              >
                {item.icon}
                {item.label}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
