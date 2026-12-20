"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { ApiError, apiFetch } from "@/lib/http/client";

export interface TemplateValue {
  kind: string;
  name: string;
  instructions: string;
  example: string | null;
  minWords: number;
  maxWords: number;
  signature: string | null;
}

/** Edits one house template. Read-only for viewers. */
export function TemplateEditor({ template, canEdit }: { template: TemplateValue; canEdit: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState(template);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const id = (field: string) => `t-${template.kind}-${field}`;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      await apiFetch(`/api/proposal-templates/${template.kind}`, {
        method: "PUT",
        body: {
          name: value.name,
          instructions: value.instructions,
          example: value.example || null,
          minWords: value.minWords,
          maxWords: value.maxWords,
          signature: value.signature || null,
        },
      });
      toast.success(`${value.name} saved`);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fieldErrors());
        toast.error(err.message);
      } else toast.error("Could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 px-4 py-4" noValidate>
      <fieldset disabled={!canEdit || busy} className="flex flex-col gap-4">
        <div className="grid gap-4 md:grid-cols-3">
          <Field id={id("name")} label="Name" error={errors.name}>
            <Input
              id={id("name")}
              value={value.name}
              onChange={(e) => setValue({ ...value, name: e.target.value })}
              maxLength={80}
            />
          </Field>
          <Field id={id("min")} label="Minimum words" error={errors.minWords}>
            <Input
              id={id("min")}
              type="number"
              min={10}
              max={1000}
              value={value.minWords}
              onChange={(e) => setValue({ ...value, minWords: Number(e.target.value) })}
            />
          </Field>
          <Field id={id("max")} label="Maximum words" error={errors.maxWords}>
            <Input
              id={id("max")}
              type="number"
              min={10}
              max={1000}
              value={value.maxWords}
              onChange={(e) => setValue({ ...value, maxWords: Number(e.target.value) })}
            />
          </Field>
        </div>
        <Field
          id={id("instructions")}
          label="Structure and tone"
          hint="Written for the AI: sections in order, tone, what to always or never say."
          error={errors.instructions}
        >
          <Textarea
            id={id("instructions")}
            value={value.instructions}
            onChange={(e) => setValue({ ...value, instructions: e.target.value })}
            className="min-h-48 font-mono text-[13px]"
            maxLength={6000}
          />
        </Field>
        <Field
          id={id("example")}
          label="Example in your format (optional)"
          hint="Paste a real one you like. The AI copies its shape, never its facts."
          error={errors.example}
        >
          <Textarea
            id={id("example")}
            value={value.example ?? ""}
            onChange={(e) => setValue({ ...value, example: e.target.value })}
            className="min-h-32"
            maxLength={6000}
          />
        </Field>
        <Field id={id("signature")} label="Signature (optional)" error={errors.signature}>
          <Textarea
            id={id("signature")}
            value={value.signature ?? ""}
            onChange={(e) => setValue({ ...value, signature: e.target.value })}
            className="min-h-16"
            maxLength={500}
          />
        </Field>
      </fieldset>
      {canEdit && (
        <div>
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save template"}
          </Button>
        </div>
      )}
    </form>
  );
}
