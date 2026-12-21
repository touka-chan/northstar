"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { accountForEmail, PERSONAS } from "@/lib/access";
import { useSession } from "@/components/session-provider";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { IconEye, IconEyeOff, IconLock, IconMail } from "@/components/ui/icons";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginForm() {
  const router = useRouter();
  const { toast } = useToast();
  const { setRole, signIn, apiStatus } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(true);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [submitting, setSubmitting] = useState(false);
  const [failed, setFailed] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const next: typeof errors = {};
    if (!EMAIL_RE.test(email.trim())) next.email = "Enter a valid email address.";
    if (password.length < 6) next.password = "Password must be at least 6 characters.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSubmitting(true);
    setFailed(false);
    const result = await signIn(email, password);
    setSubmitting(false);

    if (result.ok) {
      toast({ title: "Signed in", description: "Authenticated with the Northstar API." });
      router.push("/");
      return;
    }

    setFailed(true);
    if (result.offline) {
      // No API running: enter the demo console with the local role model.
      const account = accountForEmail(email) ?? PERSONAS["Purchasing Officer"];
      setRole(account.role);
      toast({
        title: `Signed in as ${account.name}`,
        description: "API not reachable · demo console",
      });
      router.push("/");
      return;
    }

    setErrors({ password: result.error ?? "Invalid email or password." });
  }

  return (
    <div>
      <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">Sign in</h1>
      <p className="mt-1 text-[13px] font-medium text-ink-3">
        Welcome back. Enter your credentials to continue.
      </p>

      <form onSubmit={submit} noValidate className="mt-6 flex flex-col gap-4">
        <Field label="Email" htmlFor="login-email" required error={errors.email}>
          <div className="relative">
            <IconMail className="pointer-events-none absolute left-3 top-3 size-4 text-ink-4" />
            <Input
              id="login-email"
              type="email"
              autoComplete="username"
              placeholder="you@company.com"
              className="pl-9"
              value={email}
              aria-invalid={Boolean(errors.email)}
              onChange={(event) => {
                setEmail(event.target.value);
                setErrors((current) => ({ ...current, email: undefined }));
              }}
            />
          </div>
        </Field>

        <Field label="Password" htmlFor="login-password" required error={errors.password}>
          <div className="relative">
            <IconLock className="pointer-events-none absolute left-3 top-3 size-4 text-ink-4" />
            <Input
              id="login-password"
              type={show ? "text" : "password"}
              autoComplete="current-password"
              placeholder="••••••••"
              className="pl-9 pr-10"
              value={password}
              aria-invalid={Boolean(errors.password)}
              onChange={(event) => {
                setPassword(event.target.value);
                setErrors((current) => ({ ...current, password: undefined }));
              }}
            />
            <button
              type="button"
              onClick={() => setShow((value) => !value)}
              aria-pressed={show}
              aria-label={show ? "Hide password" : "Show password"}
              className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-lg text-ink-4 transition-colors hover:bg-line-soft hover:text-ink"
            >
              {show ? <IconEyeOff className="size-4" /> : <IconEye className="size-4" />}
            </button>
          </div>
        </Field>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Checkbox
            label="Remember me"
            checked={remember}
            onChange={(event) => setRemember(event.target.checked)}
          />
          <Link href="/forgot-password" className="text-[12px] font-bold text-primary hover:underline">
            Forgot password?
          </Link>
        </div>

        {failed ? (
          <p role="alert" className="rounded-xl border border-warning/30 bg-warning-soft px-3.5 py-2.5 text-[11.5px] font-semibold text-warning">
            Wrong email or password. After 5 failed attempts the account is locked for 15 minutes.
          </p>
        ) : null}

        <Button type="submit" className="mt-1 w-full" disabled={submitting}>
          {submitting ? "Signing in…" : "Sign in"}
        </Button>
        {submitting ? (
          <p className="text-center text-[11.5px] font-medium text-ink-3" aria-live="polite">
            The server may take up to a minute to wake up on the first request.
          </p>
        ) : null}
      </form>

      <p className="mt-5 rounded-xl border border-line bg-app/60 p-3 text-[11.5px] font-medium leading-relaxed text-ink-3">
        {apiStatus === "offline" ? (
          <>
            <b className="font-extrabold text-ink-2">Demo console:</b> no API is running, so you are
            browsing local demo data. Sign in with any valid email and a password of 6+ characters to
            explore.
          </>
        ) : (
          <>Multi-branch inventory, purchasing and sales. Sign in with the demo account provided in the project README.</>
        )}
      </p>

      <p className="mt-5 text-center text-[12px] font-medium text-ink-3">
        Need access?{" "}
        <span className="font-bold text-ink-2">Contact your company administrator.</span>
      </p>
    </div>
  );
}
