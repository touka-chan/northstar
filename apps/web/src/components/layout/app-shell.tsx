"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { Header } from "./header";
import { Sidebar } from "./sidebar";

export function AppShell({ children }: { children: React.ReactNode }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const pathname = usePathname();

  // Authentication screens render full-bleed, without the console shell.
  if (pathname === "/login" || pathname === "/forgot-password") {
    return <>{children}</>;
  }

  return (
    <div className="flex min-h-dvh">
      <Sidebar drawerOpen={drawerOpen} onDrawerClose={() => setDrawerOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header onMenu={() => setDrawerOpen(true)} />
        <div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8 lg:py-7">{children}</div>
      </div>
    </div>
  );
}
