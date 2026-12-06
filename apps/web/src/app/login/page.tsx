import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = { title: "Sign in — Northstar ERP" };

export default function LoginPage() {
  return (
    <AuthShell footer="Northstar ERP · demo build · all data is synthetic">
      <LoginForm />
    </AuthShell>
  );
}
