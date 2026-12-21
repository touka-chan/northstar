"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { Permission } from "@/lib/access";
import { IconLock } from "@/components/ui/icons";
import { useSession } from "./session-provider";

/**
 * UI-level permission check. The SRS requires server-side enforcement as the
 * real boundary; this only previews what a role would see.
 */
export function AccessGate({ permission, children }: { permission: Permission | null; children: ReactNode }) {
  const { can, persona, apiUser, apiStatus } = useSession();

  // The profile (and with it the real permissions) is still loading on a hard
  // reload: never show the denied state before it resolves.
  if (!apiUser && apiStatus === "checking") {
    return (
      <main id="main" className="flex flex-col gap-4" aria-busy="true">
        <span className="sr-only">Loading your session…</span>
        <div className="h-8 w-64 max-w-full animate-pulse rounded-lg bg-line-soft" />
        <div className="h-72 w-full animate-pulse rounded-card bg-line-soft" />
      </main>
    );
  }

  if (permission && !can(permission)) {
    return (
      <main id="main" className="flex min-h-[60dvh] items-center justify-center py-16">
        <div className="card w-full max-w-md p-8 text-center">
          <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-danger-soft text-danger">
            <IconLock className="size-5" />
          </span>
          <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">403</p>
          <h1 className="mt-1 text-[20px] font-extrabold tracking-tight">Access denied</h1>
          <p className="mt-2 text-[13px] font-medium leading-relaxed text-ink-3">
            The role <b className="text-ink-2">{persona.role}</b> doesn&apos;t include the{" "}
            <code className="rounded bg-app px-1 py-0.5 font-mono text-[11px]">{permission}</code> permission
            for this page.
          </p>
          <p className="mt-2 text-[11.5px] font-medium text-ink-4">
            Roles are assigned per employee account in Master Data → Employees.
          </p>
          <Link href="/" className="btn-primary mt-6">
            Back to Overview
          </Link>
        </div>
      </main>
    );
  }

  return <>{children}</>;
}
