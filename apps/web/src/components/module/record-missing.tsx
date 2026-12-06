import Link from "next/link";
import { IconArrowLeft, IconSearch } from "@/components/ui/icons";

export function RecordMissing({
  title = "Record not found",
  description = "This record doesn't exist or was removed. Check the link, or go back to the list.",
  backHref,
  backLabel,
}: {
  title?: string;
  description?: string;
  backHref: string;
  backLabel: string;
}) {
  return (
    <main id="main" className="flex min-h-[60dvh] flex-col items-center justify-center py-16">
      <div className="card w-full max-w-md p-8 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary">
          <IconSearch className="size-5" />
        </span>
        <h1 className="mt-4 text-[20px] font-extrabold tracking-tight">{title}</h1>
        <p className="mt-2 text-[13px] font-medium leading-relaxed text-ink-3">{description}</p>
        <Link href={backHref} className="btn-primary mt-6">
          <IconArrowLeft className="size-4" />
          {backLabel}
        </Link>
      </div>
    </main>
  );
}
