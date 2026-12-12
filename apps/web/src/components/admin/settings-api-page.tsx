"use client";

import { useEffect, useState } from "react";
import { MODULE_BY_PATH } from "@/lib/modules";
import { useSession } from "@/components/session-provider";
import { ModulePage } from "@/components/module/module-page";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { SkeletonTable } from "@/components/ui/skeleton";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api";
import { settingsApi, type ApiSettings, type SettingsPatch } from "@/lib/settings-api";

const SETTINGS_MODULE = MODULE_BY_PATH.get("settings")!;

export function ApiSettingsPage() {
  const { apiUser, token } = useSession();
  if (apiUser && token) return <ApiSettings token={token} />;
  return <ModulePage module={SETTINGS_MODULE} />;
}

function ApiSettings({ token }: { token: string }) {
  const { can } = useSession();
  const { toast } = useToast();
  const canManage = can("settings.manage");
  const [data, setData] = useState<ApiSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [status, setStatus] = useState<number>();
  const [version, setVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string>();
  const [formStatus, setFormStatus] = useState<number>();
  const [displayName, setDisplayName] = useState("");
  const [legalName, setLegalName] = useState("");
  const [address, setAddress] = useState("");
  const [tolerance, setTolerance] = useState("0");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(undefined);
    setStatus(undefined);
    settingsApi
      .get(token)
      .then((value) => {
        if (cancelled) return;
        setData(value);
        setDisplayName(value.company.displayName);
        setLegalName(value.company.legalName);
        setAddress(value.company.address ?? "");
        setTolerance(String(value.stock.overReceiptTolerancePct));
        setStatus(200);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        if (cause instanceof ApiError) setStatus(cause.status);
        setError(cause instanceof ApiError ? cause.message : "Could not load settings.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, version]);

  async function save() {
    setSaving(true);
    setFormError(undefined);
    setFormStatus(undefined);
    const patch: SettingsPatch = {
      company: { displayName, legalName, address: address.trim() },
      stock: { overReceiptTolerancePct: Number(tolerance) },
    };
    try {
      const updated = await settingsApi.update(token, patch);
      setData(updated);
      setDisplayName(updated.company.displayName);
      setLegalName(updated.company.legalName);
      setAddress(updated.company.address ?? "");
      setTolerance(String(updated.stock.overReceiptTolerancePct));
      setStatus(200);
      toast({ title: "Settings saved", description: "Saved to the Northstar API." });
    } catch (cause) {
      if (cause instanceof ApiError) setFormStatus(cause.status);
      setFormError(cause instanceof ApiError ? cause.message : "Could not save the settings.");
    } finally {
      setSaving(false);
    }
  }

  if (loading && !data) return <SkeletonTable />;
  if (error) {
    return (
      <main id="main" className="flex flex-col gap-4">
        <h1 className="text-[26px] font-extrabold tracking-tight">Settings</h1>
        <section className="card p-8 text-center">
          <p role="alert" className="text-[13px] font-semibold text-danger">
            {status ? `[${status}] ` : ""}
            {error}
          </p>
          <Button variant="secondary" className="mt-3" onClick={() => setVersion((current) => current + 1)}>
            Try again
          </Button>
        </section>
      </main>
    );
  }
  if (!data) return null;

  const readOnly = !canManage;
  const fieldProps = readOnly ? { readOnly: true, tabIndex: -1 } : {};

  return (
    <main id="main" className="flex flex-col gap-4">
      <header>
        <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-4">Administration</p>
        <h1 className="mt-1 flex flex-wrap items-center gap-2 text-[26px] font-extrabold leading-tight tracking-tight">
          Settings
          <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-success">
            Live API
          </span>
        </h1>
        <p className="mt-1 text-[12.5px] font-medium text-ink-3">Company details and stock policies saved to the Northstar API.</p>
      </header>

      {readOnly ? (
        <p role="note" className="rounded-xl border border-line bg-app/60 px-3.5 py-2.5 text-[12px] font-semibold text-ink-3">
          Read-only: you have <b className="font-mono">settings.read</b> but need <b className="font-mono">settings.manage</b> to change values.
        </p>
      ) : null}
      {formError ? (
        <p role="alert" className="rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-[12px] font-semibold text-danger">
          {formStatus ? `[${formStatus}] ` : ""}
          {formError}
        </p>
      ) : null}

      <section className="card p-5">
        <Tabs
          tabs={[
            {
              id: "company",
              label: "Company",
              content: (
                <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
                  <Field label="Display name" htmlFor="settings-display-name">
                    <Input id="settings-display-name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} {...fieldProps} />
                  </Field>
                  <Field label="Legal name" htmlFor="settings-legal-name">
                    <Input id="settings-legal-name" value={legalName} onChange={(event) => setLegalName(event.target.value)} {...fieldProps} />
                  </Field>
                  <Field label="Head office address" htmlFor="settings-address" className="sm:col-span-2">
                    <Input id="settings-address" value={address} onChange={(event) => setAddress(event.target.value)} {...fieldProps} />
                  </Field>
                  <Field label="Currency" htmlFor="settings-currency" hint="Read-only">
                    <Input id="settings-currency" value={data.company.baseCurrency} readOnly tabIndex={-1} />
                  </Field>
                  <Field label="Timezone" htmlFor="settings-timezone" hint="Read-only">
                    <Input id="settings-timezone" value={data.company.timezone} readOnly tabIndex={-1} />
                  </Field>
                </div>
              ),
            },
            {
              id: "stock",
              label: "Stock policies",
              content: (
                <div className="max-w-md">
                  <Field
                    label="Over-receipt tolerance (%)"
                    htmlFor="settings-tolerance"
                    hint="0 means exact quantities only: a receipt cannot exceed the ordered amount. Above 0 allows that percent of the ordered quantity per line."
                  >
                    <Input
                      id="settings-tolerance"
                      type="number"
                      min={0}
                      max={100}
                      step={1}
                      value={tolerance}
                      onChange={(event) => setTolerance(event.target.value)}
                      {...fieldProps}
                    />
                  </Field>
                </div>
              ),
            },
          ]}
        />
        {canManage ? (
          <div className="mt-5 flex items-center gap-3 border-t border-line-soft pt-4">
            <Button onClick={save} disabled={saving}>
              {saving ? "Saving…" : "Save changes"}
            </Button>
            <span className="text-[11.5px] font-medium text-ink-3">Changes are saved immediately to the API.</span>
          </div>
        ) : null}
      </section>
    </main>
  );
}
