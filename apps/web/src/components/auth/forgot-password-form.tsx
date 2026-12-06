"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { IconArrowLeft, IconCheck, IconMail } from "@/components/ui/icons";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string>();
  const [sent, setSent] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!EMAIL_RE.test(email.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    setError(undefined);
    setSent(true);
  }

  if (sent) {
    return (
      <div>
        <span className="grid size-12 place-items-center rounded-2xl bg-success-soft text-success">
          <IconCheck className="size-5" />
        </span>
        <h1 className="mt-4 text-[26px] font-extrabold leading-tight tracking-tight">Check your inbox</h1>
        <p className="mt-2 text-[13px] font-medium leading-relaxed text-ink-3">
          If an account exists for <b className="text-ink-2">{email}</b>, a reset link is on its way. The
          link expires after 30 minutes.
        </p>
        <Link href="/login" className="btn-primary mt-6">
          <IconArrowLeft className="size-4" />
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">Reset password</h1>
      <p className="mt-1 text-[13px] font-medium text-ink-3">
        Enter the email linked to your account and we&apos;ll send a reset link.
      </p>
      <form onSubmit={submit} noValidate className="mt-6 flex flex-col gap-4">
        <Field label="Email" htmlFor="forgot-email" required error={error}>
          <div className="relative">
            <IconMail className="pointer-events-none absolute left-3 top-3 size-4 text-ink-4" />
            <Input
              id="forgot-email"
              type="email"
              autoComplete="username"
              placeholder="ana.alvarez@northstar.ph"
              className="pl-9"
              value={email}
              aria-invalid={Boolean(error)}
              onChange={(event) => {
                setEmail(event.target.value);
                setError(undefined);
              }}
            />
          </div>
        </Field>
        <Button type="submit" className="w-full">
          Send reset link
        </Button>
      </form>
      <Link
        href="/login"
        className="mt-5 inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-3 transition-colors hover:text-ink"
      >
        <IconArrowLeft className="size-3.5" />
        Back to sign in
      </Link>
    </div>
  );
}
