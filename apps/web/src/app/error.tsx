"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main id="main" className="flex min-h-[70dvh] flex-col items-center justify-center py-16">
      <div className="card w-full max-w-md p-8 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-danger-soft text-[20px] font-extrabold text-danger">
          !
        </span>
        <h1 className="mt-4 text-[20px] font-extrabold tracking-tight">Something went wrong</h1>
        <p className="mt-2 text-[13px] font-medium leading-relaxed text-ink-3">
          The page failed to load. Your data was not changed.
          {error.digest ? (
            <span className="mt-1 block text-[11px] text-ink-4">Reference: {error.digest}</span>
          ) : null}
        </p>
        <Button className="mt-6" onClick={reset}>
          Try again
        </Button>
      </div>
    </main>
  );
}
