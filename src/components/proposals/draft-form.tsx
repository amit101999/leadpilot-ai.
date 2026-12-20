"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Time } from "@/components/ui/time";
import { ApiError, apiFetch } from "@/lib/http/client";
import { cn } from "@/lib/ui/cn";

type Kind = "UPWORK_PROPOSAL" | "COLD_EMAIL" | "DIRECT_MESSAGE";
type Source = "JOB" | "JOB_DESCRIPTION" | "BUSINESS_INFO";

const KINDS: { value: Kind; label: string }[] = [
  { value: "UPWORK_PROPOSAL", label: "Upwork proposal" },
  { value: "COLD_EMAIL", label: "Cold e-mail" },
  { value: "DIRECT_MESSAGE", label: "LinkedIn / direct message" },
];

const SOURCES: { value: Source; label: string; hint: string; kind: Kind }[] = [
  { value: "JOB", label: "Saved job", hint: "A job already in LeadPilot", kind: "UPWORK_PROPOSAL" },
  {
    value: "JOB_DESCRIPTION",
    label: "Paste a job description",
    hint: "From Upwork or anywhere",
    kind: "UPWORK_PROPOSAL",
  },
  {
    value: "BUSINESS_INFO",
    label: "Paste business info",
    hint: "What they do, website text, notes",
    kind: "COLD_EMAIL",
  },
];

interface JobOption {
  id: string;
  title: string;
  firstSeenAt: string | null;
  score: number | null;
}

/** Start a draft from a saved job, a pasted job description, or pasted notes about a business. */
export function DraftForm({ job: initialJob }: { job: { id: string; title: string } | null }) {
  const router = useRouter();
  const [source, setSource] = useState<Source>(initialJob ? "JOB" : "JOB_DESCRIPTION");
  const [kind, setKind] = useState<Kind>("UPWORK_PROPOSAL");
  const [kindTouched, setKindTouched] = useState(false);
  const [job, setJob] = useState(initialJob);
  const [search, setSearch] = useState("");
  const [options, setOptions] = useState<JobOption[]>([]);
  const [searching, setSearching] = useState(false);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  function pickSource(next: Source) {
    setSource(next);
    setError(undefined);
    // The type follows the source until the user picks one themselves.
    if (!kindTouched) setKind(SOURCES.find((s) => s.value === next)!.kind);
  }

  // Job search: newest jobs at first, then matches as the user types (debounced).
  useEffect(() => {
    if (source !== "JOB" || job) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const found = await apiFetch<JobOption[]>(
          `/api/proposal-drafts/job-options?search=${encodeURIComponent(search.trim())}`,
          { signal: controller.signal },
        );
        setOptions(found);
      } catch (err) {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          toast.error(err instanceof ApiError ? err.message : "Jobs could not be loaded.");
        }
      } finally {
        setSearching(false);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [source, job, search]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const body =
        source === "JOB"
          ? { sourceType: source, kind, jobId: job?.id }
          : { sourceType: source, kind, sourceTitle: title || undefined, sourceText: text };
      const result = await apiFetch<{ draftId: string; error: string | null }>("/api/proposal-drafts", {
        method: "POST",
        body,
      });
      if (result.error) toast.error(`The draft could not be written: ${result.error}`);
      router.push(`/proposals/${result.draftId}`);
    } catch (err) {
      const fields = err instanceof ApiError ? err.fieldErrors() : {};
      setError(
        fields.sourceText ??
          fields.jobId ??
          (err instanceof ApiError ? err.message : "Could not start the draft."),
      );
      setBusy(false);
    }
  }

  const ready = source === "JOB" ? job !== null : text.trim().length >= 20;
  const business = source === "BUSINESS_INFO";

  return (
    <form onSubmit={submit} className="flex flex-col gap-5 px-4 py-4" noValidate>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-[13px] font-medium text-ink">Start from</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {SOURCES.map((s) => (
            <label
              key={s.value}
              className={cn(
                "flex cursor-pointer flex-col rounded-control border px-3 py-2.5 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent",
                source === s.value ? "border-accent bg-accent-soft" : "border-line-strong hover:bg-sunken",
              )}
            >
              <span className="flex items-center gap-2 font-medium">
                <input
                  type="radio"
                  name="source"
                  id={`d-source-${s.value}`}
                  value={s.value}
                  checked={source === s.value}
                  onChange={() => pickSource(s.value)}
                />
                {s.label}
              </span>
              <span className="pl-6 text-[13px] text-muted">{s.hint}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <Field id="d-kind" label="What to write">
        <Select
          id="d-kind"
          value={kind}
          onChange={(e) => {
            setKind(e.target.value as Kind);
            setKindTouched(true);
          }}
          className="max-w-xs"
        >
          {KINDS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </Select>
      </Field>

      {source === "JOB" ? (
        job ? (
          <div className="flex flex-wrap items-center gap-3 rounded-control border border-line px-3 py-2.5 text-sm">
            <span>
              Saved job: <span className="font-medium">{job.title}</span>
            </span>
            <Button type="button" size="sm" variant="ghost" onClick={() => setJob(null)} disabled={busy}>
              Change
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <Field
              id="d-job-search"
              label="Find a saved job"
              hint="Search by title or Upwork id"
              error={error}
            >
              <Input
                id="d-job-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="e.g. Shopify"
                autoComplete="off"
              />
            </Field>
            <ul
              className="flex flex-col divide-y divide-line rounded-control border border-line"
              aria-label="Matching jobs"
            >
              {options.length === 0 ? (
                <li className="px-3 py-2.5 text-[13px] text-muted">
                  {searching ? "Searching…" : "No saved jobs match."}
                </li>
              ) : (
                options.map((o) => (
                  <li key={o.id}>
                    <button
                      type="button"
                      onClick={() => setJob({ id: o.id, title: o.title })}
                      className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm hover:bg-sunken focus-visible:bg-sunken"
                    >
                      <span className="font-medium">{o.title}</span>
                      <span className="shrink-0 text-[13px] text-muted">
                        {o.score !== null && `Score ${o.score} · `}
                        <Time value={o.firstSeenAt} />
                      </span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          </div>
        )
      ) : (
        <>
          <Field id="d-title" label={business ? "Company name (optional)" : "Job title (optional)"}>
            <Input
              id="d-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={business ? "e.g. Acme Logistics" : "e.g. Shopify inventory sync"}
              maxLength={200}
            />
          </Field>
          <Field
            id="d-text"
            label={business ? "About their business" : "Job description"}
            hint={
              business
                ? "Paste what they do, text from their website, the contact's role, and why you're reaching out."
                : "Paste the full job post."
            }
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

      <div>
        <Button type="submit" disabled={busy || !ready}>
          {busy ? "Writing… (up to a minute)" : "Generate draft"}
        </Button>
      </div>
    </form>
  );
}
