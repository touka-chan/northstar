"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { FormFieldDef, ModuleDef, ModuleRow } from "@/lib/modules";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { IconArrowLeft } from "@/components/ui/icons";
import { ModuleIcon } from "./icon-map";

function deriveFields(module: ModuleDef): FormFieldDef[] {
  const fields: FormFieldDef[] = module.columns
    .filter((column) => column.kind !== "status")
    .map((column, index) => ({
      name: column.key,
      label: column.label,
      type: column.kind === "number" || column.kind === "money" ? "number" : "text",
      required: index === 0,
    }));
  const statuses = Array.from(
    new Set(module.rows.map((entry) => String(entry.cells.status ?? "")).filter(Boolean))
  );
  if (statuses.length) fields.push({ name: "status", label: "Status", type: "select", options: statuses });
  fields.push({ name: "notes", label: "Notes", type: "textarea" });
  return fields;
}

export function RecordForm({ module, initial }: { module: ModuleDef; initial?: ModuleRow }) {
  const fields = module.formFields ?? deriveFields(module);
  const router = useRouter();
  const { toast } = useToast();
  const [values, setValues] = useState<Record<string, string | boolean>>(() => {
    const start: Record<string, string | boolean> = {};
    for (const field of fields) {
      const raw = initial?.cells[field.name];
      if (field.type === "checkbox") start[field.name] = raw === "Yes" || raw === "true";
      else if (field.type === "select") start[field.name] = raw !== undefined ? String(raw) : (field.options?.[0] ?? "");
      else start[field.name] = raw !== undefined ? String(raw) : "";
    }
    return start;
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  function setValue(name: string, value: string | boolean) {
    setValues((current) => ({ ...current, [name]: value }));
    setErrors((current) => {
      if (!current[name]) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    for (const field of fields) {
      const value = values[field.name];
      if (field.required && (value === "" || value === undefined || value === false)) {
        nextErrors[field.name] = `${field.label} is required.`;
      }
      if (field.type === "number" && value !== "" && Number.isNaN(Number(value))) {
        nextErrors[field.name] = `${field.label} must be a number.`;
      }
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      toast({ title: "Check the highlighted fields", description: "Some required values are missing.", tone: "error" });
      return;
    }
    setSaving(true);
    window.setTimeout(() => {
      toast({
        title: initial ? `${module.singular} updated` : `${module.singular} created`,
        description: "Demo only: nothing is persisted until the API is connected.",
      });
      router.push(`/${module.path}`);
    }, 350);
  }

  return (
    <main id="main" className="flex flex-col gap-4">
      <header>
        <Link
          href={`/${module.path}`}
          className="inline-flex items-center gap-1.5 text-[12px] font-bold text-ink-3 transition-colors hover:text-ink"
        >
          <IconArrowLeft className="size-3.5" />
          Back to {module.title}
        </Link>
        <h1 className="mt-2 flex items-center gap-2 text-[26px] font-extrabold leading-tight tracking-tight">
          <ModuleIcon name={module.icon} className="size-5 text-primary" />
          {initial ? `Edit ${module.singular}` : `New ${module.singular}`}
        </h1>
        <p className="mt-1 text-[12.5px] font-medium text-ink-3">
          {initial ? `Editing ${initial.id}.` : `Create a demo ${module.singular.toLowerCase()}.`} Nothing is
          persisted until the API is connected.
        </p>
      </header>

      <form onSubmit={submit} className="card p-5" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          {fields.map((field) => {
            const id = `${module.path.replace(/\//g, "-")}-${field.name}`;
            const value = values[field.name];
            const className = field.half ? "" : "sm:col-span-2";
            if (field.type === "checkbox") {
              return (
                <div key={field.name} className={className}>
                  <Checkbox
                    id={id}
                    label={field.label}
                    checked={Boolean(value)}
                    onChange={(event) => setValue(field.name, event.target.checked)}
                  />
                  {field.hint ? <p className="mt-1 text-[11.5px] font-medium text-ink-3">{field.hint}</p> : null}
                </div>
              );
            }
            return (
              <Field
                key={field.name}
                label={field.label}
                htmlFor={id}
                required={field.required}
                error={errors[field.name]}
                hint={field.hint}
                className={className}
              >
                {field.type === "select" ? (
                  <Select
                    id={id}
                    value={String(value ?? "")}
                    onChange={(event) => setValue(field.name, event.target.value)}
                  >
                    <option value="">Select…</option>
                    {field.options?.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </Select>
                ) : field.type === "textarea" ? (
                  <Textarea
                    id={id}
                    value={String(value ?? "")}
                    placeholder={field.placeholder}
                    onChange={(event) => setValue(field.name, event.target.value)}
                  />
                ) : (
                  <Input
                    id={id}
                    type={field.type === "date" ? "date" : field.type === "number" ? "number" : "text"}
                    value={String(value ?? "")}
                    placeholder={field.placeholder}
                    onChange={(event) => setValue(field.name, event.target.value)}
                  />
                )}
              </Field>
            );
          })}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-line-soft pt-4">
          <Link href={`/${module.path}`} className="btn-primary h-10 bg-card text-ink-2 hover:bg-line-soft">
            Cancel
          </Link>
          <Button type="submit" disabled={saving}>
            {saving ? "Saving…" : initial ? `Save ${module.singular}` : `Create ${module.singular}`}
          </Button>
        </div>
      </form>
    </main>
  );
}
