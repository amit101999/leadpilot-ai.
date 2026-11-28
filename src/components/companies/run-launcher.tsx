"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { ApiError, apiFetch, newIdempotencyKey } from "@/lib/http/client";

/** Same formula as suggestedCreditCap (criteria-schema.ts): search pages + enrichment for 2x the target. */
function suggested(maxResults: number): number {
  const candidates = maxResults * 2;
  return Math.min(5000, Math.max(1, Math.ceil(candidates / 100)) + candidates);
}

/** Starts a run with its own limits. Shows the most it can cost before anything is spent. */
export function RunLauncher({
  searchId,
  defaultMaxResults,
  defaultMaxCredits,
  disabled,
}: {
  searchId: string;
  defaultMaxResults: number;
  defaultMaxCredits: number;
  disabled?: string;
}) {
  const router = useRouter();
  const [maxResults, setMaxResults] = useState(defaultMaxResults);
  const [maxCredits, setMaxCredits] = useState(defaultMaxCredits);
  const [creditsTouched, setCreditsTouched] = useState(false);
  const [busy, setBusy] = useState(false);

  async function start() {
    setBusy(true);
    try {
      const run = await apiFetch<{ id: string }>(`/api/company-searches/${searchId}/runs`, {
        method: "POST",
        body: { maxResults, maxCredits },
        headers: { "idempotency-key": newIdempotencyKey() },
      });
      router.push(`/companies/runs/${run.id}`);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "The search could not be started.");
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 px-4 py-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="run-max-results"
          label="Relevant companies to collect"
          hint="The run stops as soon as it has this many."
        >
          <Input
            id="run-max-results"
            type="number"
            min={1}
            max={1000}
            value={maxResults}
            onChange={(e) => {
              const next = Math.max(1, Math.min(1000, Number(e.target.value) || 1));
              setMaxResults(next);
              if (!creditsTouched) setMaxCredits(suggested(next));
            }}
          />
        </Field>
        <Field
          id="run-max-credits"
          label="Credit cap"
          hint="Hard limit. 1 credit per 100 companies searched, 1 per company enriched (free if enriched in the last 90 days)."
        >
          <Input
            id="run-max-credits"
            type="number"
            min={2}
            max={5000}
            value={maxCredits}
            onChange={(e) => {
              setCreditsTouched(true);
              setMaxCredits(Math.max(2, Math.min(5000, Number(e.target.value) || 2)));
            }}
          />
        </Field>
      </div>
      <p className="text-[13px] text-muted" role="status">
        This run will spend <strong className="text-ink">at most {maxCredits} Apollo credits</strong>, usually
        fewer.
      </p>
      <div>
        <Button onClick={start} disabled={busy || Boolean(disabled)} title={disabled}>
          {busy ? "Starting…" : "Start search"}
        </Button>
        {disabled && <p className="mt-2 text-[13px] text-muted">{disabled}</p>}
      </div>
    </div>
  );
}
