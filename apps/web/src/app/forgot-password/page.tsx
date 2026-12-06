import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export const metadata: Metadata = { title: "Reset password — Northstar ERP" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell footer="Northstar ERP · demo build · all data is synthetic">
      <ForgotPasswordForm />
    </AuthShell>
  );
}
