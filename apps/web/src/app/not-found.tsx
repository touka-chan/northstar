import Link from "next/link";
import { IconArrowLeft, IconSearch } from "@/components/ui/icons";

export default function NotFound() {
  return (
    <main id="main" className="flex min-h-[70dvh] flex-col items-center justify-center py-16">
      <div className="card w-full max-w-md p-8 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary">
          <IconSearch className="size-5" />
        </span>
        <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">404</p>
        <h1 className="mt-1 text-[20px] font-extrabold tracking-tight">Page not found</h1>
        <p className="mt-2 text-[13px] font-medium leading-relaxed text-ink-3">
          This record or module doesn&apos;t exist. Check the link, or go back to the Overview.
        </p>
        <Link href="/" className="btn-primary mt-6">
          <IconArrowLeft className="size-4" />
          Back to Overview
        </Link>
      </div>
    </main>
  );
}
