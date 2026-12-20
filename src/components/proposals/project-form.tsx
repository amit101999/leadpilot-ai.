"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ChipInput } from "@/components/ui/chip-input";
import { Field, Input, Textarea } from "@/components/ui/field";
import { ApiError, apiFetch } from "@/lib/http/client";

export interface ProjectFormValue {
  title: string;
  industry: string;
  problem: string;
  solution: string;
  outcomes: string;
  duration: string;
  stack: string[];
  tags: string[];
  links: string[];
}

export const EMPTY_PROJECT: ProjectFormValue = {
  title: "",
  industry: "",
  problem: "",
  solution: "",
  outcomes: "",
  duration: "",
  stack: [],
  tags: [],
  links: [],
};

/** Add or edit a past project. Saving also embeds it; an embedding failure is reported but the save stands. */
export function ProjectForm({ projectId, initial }: { projectId?: string; initial: ProjectFormValue }) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [linksText, setLinksText] = useState(initial.links.join("\n"));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof ProjectFormValue>(key: K, next: ProjectFormValue[K]) =>
    setValue((v) => ({ ...v, [key]: next }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setErrors({});
    const body = {
      ...value,
      industry: value.industry || null,
      outcomes: value.outcomes || null,
      duration: value.duration || null,
      links: linksText
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean),
    };
    try {
      const result = await apiFetch<{ project: { id: string }; indexError: string | null }>(
        projectId ? `/api/past-projects/${projectId}` : "/api/past-projects",
        { method: projectId ? "PATCH" : "POST", body },
      );
      if (result.indexError) {
        toast.warning(
          `Saved, but not indexed yet: ${result.indexError}. It is retried before the next draft.`,
        );
      } else {
        toast.success("Project saved");
      }
      router.push("/past-projects");
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fieldErrors());
        toast.error(err.message);
      } else {
        toast.error("Could not be saved.");
      }
    } finally {
      setBusy(false);
    }
  }

  const err = (key: string) => errors[key];
  const linkError = Object.entries(errors).find(([k]) => k.startsWith("links"))?.[1];

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 px-4 py-4" noValidate>
      <div className="grid gap-4 md:grid-cols-2">
        <Field id="p-title" label="Project title" error={err("title")}>
          <Input
            id="p-title"
            value={value.title}
            onChange={(e) => set("title", e.target.value)}
            maxLength={160}
            required
            aria-invalid={err("title") ? true : undefined}
          />
        </Field>
        <Field id="p-industry" label="Client industry (optional)" error={err("industry")}>
          <Input
            id="p-industry"
            value={value.industry}
            onChange={(e) => set("industry", e.target.value)}
            placeholder="e.g. US healthcare SaaS"
            maxLength={120}
          />
        </Field>
      </div>
      <Field id="p-problem" label="Problem: what the client needed" error={err("problem")}>
        <Textarea
          id="p-problem"
          value={value.problem}
          onChange={(e) => set("problem", e.target.value)}
          maxLength={4000}
          aria-invalid={err("problem") ? true : undefined}
        />
      </Field>
      <Field id="p-solution" label="Solution: what you built" error={err("solution")}>
        <Textarea
          id="p-solution"
          value={value.solution}
          onChange={(e) => set("solution", e.target.value)}
          maxLength={4000}
          aria-invalid={err("solution") ? true : undefined}
        />
      </Field>
      <Field
        id="p-outcomes"
        label="Outcomes and metrics (optional)"
        hint="Only real, checkable results. The AI may quote these word for word."
        error={err("outcomes")}
      >
        <Textarea
          id="p-outcomes"
          value={value.outcomes}
          onChange={(e) => set("outcomes", e.target.value)}
          maxLength={2000}
          className="min-h-16"
        />
      </Field>
      <div className="grid gap-4 md:grid-cols-3">
        <Field id="p-stack" label="Tech stack" hint="Press Enter after each item." error={err("stack")}>
          <ChipInput id="p-stack" value={value.stack} onChange={(next) => set("stack", next)} max={30} />
        </Field>
        <Field id="p-tags" label="Tags" hint="e.g. ecommerce, automation" error={err("tags")}>
          <ChipInput id="p-tags" value={value.tags} onChange={(next) => set("tags", next)} max={30} />
        </Field>
        <Field id="p-duration" label="Duration (optional)" error={err("duration")}>
          <Input
            id="p-duration"
            value={value.duration}
            onChange={(e) => set("duration", e.target.value)}
            placeholder="e.g. 3 months"
            maxLength={80}
          />
        </Field>
      </div>
      <Field id="p-links" label="Links (optional, one per line)" error={linkError}>
        <Textarea
          id="p-links"
          value={linksText}
          onChange={(e) => setLinksText(e.target.value)}
          placeholder="https://..."
          className="min-h-16"
        />
      </Field>
      <div className="flex gap-2">
        <Button
          type="submit"
          disabled={busy || !value.title.trim() || !value.problem.trim() || !value.solution.trim()}
        >
          {busy ? "Saving and indexing…" : projectId ? "Save changes" : "Add project"}
        </Button>
        <Button type="button" variant="ghost" onClick={() => router.push("/past-projects")} disabled={busy}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
