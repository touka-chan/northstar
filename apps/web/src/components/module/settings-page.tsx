"use client";

import { useState, type FormEvent } from "react";
import type { ModuleDef } from "@/lib/modules";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";

function SettingsForm({
  module,
  fields,
}: {
  module: ModuleDef;
  fields: NonNullable<ModuleDef["settingsTabs"]>[number]["fields"];
}) {
  const { toast } = useToast();
  const [values, setValues] = useState<Record<string, string | boolean>>(() => {
    const start: Record<string, string | boolean> = {};
    for (const field of fields) {
      if (field.type === "checkbox") start[field.name] = true;
      else if (field.type === "select") start[field.name] = field.options?.[0] ?? "";
      else start[field.name] = "";
    }
    return start;
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  function submit(event: FormEvent) {
    event.preventDefault();
    const next: Record<string, string> = {};
    for (const field of fields) {
      if (field.required && !values[field.name]) next[field.name] = `${field.label} is required.`;
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    toast({ title: "Settings saved", description: "Demo only: configuration is not persisted yet." });
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map((field) => {
          const id = `${module.path}-${field.name}`;
          const className = field.half ? "" : "sm:col-span-2";
          if (field.type === "checkbox") {
            return (
              <div key={field.name} className={className}>
                <Checkbox
                  id={id}
                  label={field.label}
                  checked={Boolean(values[field.name])}
                  onChange={(event) =>
                    setValues((current) => ({ ...current, [field.name]: event.target.checked }))
                  }
                />
              </div>
            );
          }
          return (
            <Field key={field.name} label={field.label} htmlFor={id} required={field.required} error={errors[field.name]} className={className}>
              {field.type === "select" ? (
                <Select
                  id={id}
                  value={String(values[field.name] ?? "")}
                  onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))}
                >
                  {field.options?.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </Select>
              ) : field.type === "textarea" ? (
                <Textarea
                  id={id}
                  value={String(values[field.name] ?? "")}
                  onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))}
                />
              ) : (
                <Input
                  id={id}
                  value={String(values[field.name] ?? "")}
                  onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))}
                />
              )}
            </Field>
          );
        })}
      </div>
      <div className="mt-5 flex justify-end border-t border-line-soft pt-4">
        <Button type="submit">Save changes</Button>
      </div>
    </form>
  );
}

export function SettingsPage({ module }: { module: ModuleDef }) {
  const tabs = module.settingsTabs ?? [];
  return (
    <main id="main" className="flex flex-col gap-4">
      <header>
        <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">{module.title}</h1>
        <p className="mt-1 text-[12.5px] font-medium text-ink-3">{module.description}</p>
      </header>
      <section className="card p-5">
        <Tabs
          tabs={tabs.map((tab) => ({
            id: tab.id,
            label: tab.label,
            content: (
              <div>
                <p className="mb-4 text-[12px] font-medium text-ink-3">{tab.description}</p>
                <SettingsForm module={module} fields={tab.fields} />
              </div>
            ),
          }))}
        />
      </section>
    </main>
  );
}
