"use client";

import { useEffect, useState } from "react";
import { IconMoon, IconSun } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

const THEME_KEY = "northstar-theme";

/**
 * Toggles the `.dark` class on <html>. The saved theme is applied before paint
 * by a small inline script in the root layout, so there is no flash.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
  }, []);

  function toggle() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    document.documentElement.style.colorScheme = next ? "dark" : "light";
    try {
      window.localStorage.setItem(THEME_KEY, next ? "dark" : "light");
    } catch {
      /* storage unavailable */
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={dark}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-card text-ink-2 transition-colors hover:bg-line-soft hover:text-ink",
        className
      )}
    >
      {dark ? <IconSun className="size-4" /> : <IconMoon className="size-4" />}
    </button>
  );
}
