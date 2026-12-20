"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { ApiError, apiFetch } from "@/lib/http/client";

const KINDS = [
  { value: "UPWORK_PROPOSAL", label: "Upwork proposal" },
  { value: "COLD_EMAIL", label: "Cold e-mail" },
  { value: "DIRECT_MESSAGE", label: "LinkedIn / direct message" },
] as const;

/** Paste a job description (or pick a saved job via ?jobId) and generate the first version. */
export function DraftForm({ job }: { job: { id: string; title: string } | null }) {
  const router = useRouter();
  const [kind, setKind] = useState<string>("UPWORK_PROPOSAL");
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const body = job
        ? { kind, jobId: job.id }
        : { kind, sourceTitle: title || undefined, sourceText: text };
      const result = await apiFetch<{ draftId: string; error: string | null }>("/api/proposal-drafts", {
        method: "POST",
        body,
      });
      if (result.error) toast.error(`The draft could not be written: ${result.error}`);
      router.push(`/proposals/${result.draftId}`);
    } catch (err) {
      const message =
        err instanceof ApiError
          ? (err.fieldErrors().sourceText ?? err.message)
          : "Could not start the draft.";
      setError(message);
      setBusy(false);
    }
  }

  const ready = job !== null || text.trim().length >= 20;

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 px-4 py-4" noValidate>
      <Field id="d-kind" label="What to write">
        <Select id="d-kind" value={kind} onChange={(e) => setKind(e.target.value)} className="max-w-xs">
          {KINDS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </Select>
      </Field>
      {job ? (
        <p className="text-sm">
          From saved job: <span className="font-medium">{job.title}</span>. Its description is copied into the
          draft.
        </p>
      ) : (
        <>
          <Field id="d-title" label="Title (optional)">
            <Input
              id="d-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Job title or prospect name"
              maxLength={200}
            />
          </Field>
          <Field
            id="d-text"
            label="Job description or notes about the prospect"
            hint="Paste the full job post. For a cold e-mail, describe the company and why you are reaching out."
            error={error}
          >
            <Textarea
              id="d-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="min-h-64"
              maxLength={20000}
              aria-invalid={error ? true : undefined}
            />
          </Field>
        </>
      )}
      {job && error && (
        <p role="alert" className="text-[13px] text-danger">
          {error}
        </p>
      )}
      <div>
        <Button type="submit" disabled={busy || !ready}>
          {busy ? "Writing… (up to a minute)" : "Generate draft"}
        </Button>
      </div>
    </form>
  );
}
