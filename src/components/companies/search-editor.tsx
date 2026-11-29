"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ChipInput } from "@/components/ui/chip-input";
import { Field, Input } from "@/components/ui/field";
import { Panel } from "@/components/ui/panel";
import { ApiError, apiFetch } from "@/lib/http/client";
import { APOLLO_INDUSTRIES, unknownIndustries } from "@/modules/company-search/apollo-industries";
import { EMPLOYEE_PRESETS, type SearchFormValue } from "./search-form-value";

const SENIORITY_OPTIONS = [
  { value: "owner", label: "Owner" },
  { value: "founder", label: "Founder" },
  { value: "c_suite", label: "C-suite (CEO, CTO...)" },
  { value: "partner", label: "Partner" },
  { value: "vp", label: "VP" },
  { value: "head", label: "Head of" },
  { value: "director", label: "Director" },
  { value: "manager", label: "Manager" },
  { value: "senior", label: "Senior" },
] as const;

const CONTACT_TITLE_SUGGESTIONS = [
  "ceo",
  "founder",
  "co-founder",
  "managing director",
  "director",
  "cto",
  "cio",
  "it head",
  "it manager",
  "operations manager",
  "head of operations",
  "sales director",
  "head of sales",
  "marketing manager",
  "finance manager",
  "cfo",
  "procurement manager",
  "general manager",
] as const;

interface PreviewResult {
  totalEntries: number;
  sample: { name: string | null; domain: string | null }[];
  hints: string[];
  creditsUsed: number;
}

function toPayload(v: SearchFormValue) {
  const money = (s: string) => (s.trim() === "" ? null : Number(s.replace(/[^\d]/g, "")));
  return {
    name: v.name,
    description: v.description.trim() || null,
    defaultMaxResults: v.defaultMaxResults,
    criteria: {
      apollo: {
        keywordTags: v.keywordTags,
        excludeKeywordTags: v.excludeKeywordTags,
        nameContains: v.nameContains.trim() || null,
        industries: v.industries,
        locations: v.locations,
        excludeLocations: v.excludeLocations,
        employeeRanges: v.employeeRanges,
        revenueMin: money(v.revenueMin),
        revenueMax: money(v.revenueMax),
        technologies: v.technologies,
      },
      relevance: {
        mustMatch: v.mustMatch,
        minMatches: v.minMatches,
        exclude: v.exclude,
        ai: { enabled: v.aiEnabled, idealCompany: v.idealCompany },
      },
      contacts: {
        titles: v.contactTitles,
        seniorities: v.contactSeniorities,
        similarTitles: v.contactSimilarTitles,
        perCompany: v.contactsPerCompany,
      },
    },
  };
}

/** Creates or edits a company search. Every category, keyword and filter is user data, never code. */
export function SearchEditor({ searchId, initial }: { searchId?: string; initial: SearchFormValue }) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [preview, setPreview] = useState<PreviewResult | null>(null);

  /** One Apollo search with the current (unsaved) filters: 1 credit. */
  async function testFilters() {
    setTesting(true);
    setErrors({});
    try {
      setPreview(
        await apiFetch<PreviewResult>("/api/company-searches/preview", {
          method: "POST",
          body: { criteria: toPayload(value).criteria },
        }),
      );
    } catch (error) {
      setPreview(null);
      if (error instanceof ApiError) {
        setErrors(error.fieldErrors());
        toast.error(error.message);
      } else toast.error("The filters could not be tested.");
    } finally {
      setTesting(false);
    }
  }
  const set = <K extends keyof SearchFormValue>(key: K, next: SearchFormValue[K]) =>
    setValue((v) => ({ ...v, [key]: next }));
  const err = (path: string) => errors[path];

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setErrors({});
    try {
      const saved = await apiFetch<{ id: string }>(
        searchId ? `/api/company-searches/${searchId}` : "/api/company-searches",
        { method: searchId ? "PUT" : "POST", body: toPayload(value) },
      );
      toast.success(searchId ? "Search saved" : "Search created");
      router.push(`/companies/${saved.id}`);
      router.refresh();
    } catch (error) {
      if (error instanceof ApiError) {
        setErrors(error.fieldErrors());
        toast.error(error.message);
      } else toast.error("The search could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  const toggleRange = (min: number, max: number) =>
    set(
      "employeeRanges",
      value.employeeRanges.some((r) => r.min === min)
        ? value.employeeRanges.filter((r) => r.min !== min)
        : [...value.employeeRanges, { min, max }],
    );

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6" noValidate>
      <Panel id="basics" title="Search">
        <div className="grid gap-4 px-4 py-4 md:grid-cols-2">
          <Field
            id="name"
            label="Name / category"
            error={err("name")}
            hint='e.g. "Zoho consulting partners in India"'
          >
            <Input
              id="name"
              value={value.name}
              onChange={(e) => set("name", e.target.value)}
              maxLength={120}
              required
            />
          </Field>
          <Field
            id="defaultMaxResults"
            label="Companies to collect per run"
            hint="1-1,000. You can change it for each run."
          >
            <Input
              id="defaultMaxResults"
              type="number"
              min={1}
              max={1000}
              value={value.defaultMaxResults}
              onChange={(e) =>
                set("defaultMaxResults", Math.max(1, Math.min(1000, Number(e.target.value) || 1)))
              }
            />
          </Field>
          <div className="md:col-span-2">
            <Field id="description" label="Notes (optional)">
              <Input
                id="description"
                value={value.description}
                onChange={(e) => set("description", e.target.value)}
              />
            </Field>
          </div>
        </div>
      </Panel>

      <Panel
        id="apollo-filters"
        title="Apollo filters"
        description="Narrow Apollo's own search. Cheap: 1 credit per 100 companies found."
      >
        <div className="grid gap-4 px-4 py-4 md:grid-cols-2">
          <Field
            id="keywordTags"
            label="Keyword tags"
            error={err("criteria.apollo.keywordTags")}
            hint="Companies tagged with any of these, e.g. zoho, erp consulting, web development."
          >
            <ChipInput
              id="keywordTags"
              value={value.keywordTags}
              onChange={(v) => set("keywordTags", v)}
              placeholder="Type and press Enter"
            />
          </Field>
          <Field id="excludeKeywordTags" label="Exclude keyword tags" hint="e.g. staffing, recruiting.">
            <ChipInput
              id="excludeKeywordTags"
              value={value.excludeKeywordTags}
              onChange={(v) => set("excludeKeywordTags", v)}
              max={150}
            />
          </Field>
          <Field
            id="locations"
            label="HQ locations"
            hint="Countries, US states, cities or ZIP codes, e.g. india, texas, london."
          >
            <ChipInput id="locations" value={value.locations} onChange={(v) => set("locations", v)} />
          </Field>
          <Field id="excludeLocations" label="Exclude HQ locations">
            <ChipInput
              id="excludeLocations"
              value={value.excludeLocations}
              onChange={(v) => set("excludeLocations", v)}
            />
          </Field>
          <Field
            id="industries"
            label="Industries"
            error={
              unknownIndustries(value.industries).length > 0
                ? `Not Apollo industry names, so they match no company: ${unknownIndustries(value.industries).join(", ")}. Pick from the suggestions (e.g. paint makers are "chemicals").`
                : undefined
            }
            hint='Exact Apollo names; start typing for suggestions, e.g. "chemicals", "information technology & services". Every filter group must match, so a wrong name gives 0 results.'
          >
            <ChipInput
              id="industries"
              value={value.industries}
              onChange={(v) => set("industries", v)}
              suggestions={APOLLO_INDUSTRIES}
              invalid={unknownIndustries(value.industries).length > 0}
            />
          </Field>
          <Field
            id="technologies"
            label="Technologies used"
            hint="Apollo technology ids, e.g. zoho_crm, salesforce, wordpress_org."
          >
            <ChipInput
              id="technologies"
              value={value.technologies}
              onChange={(v) => set("technologies", v)}
            />
          </Field>
          <Field id="nameContains" label="Company name contains (optional)">
            <Input
              id="nameContains"
              value={value.nameContains}
              onChange={(e) => set("nameContains", e.target.value)}
              maxLength={100}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field id="revenueMin" label="Revenue from (USD)" error={err("criteria.apollo.revenueMin")}>
              <Input
                id="revenueMin"
                inputMode="numeric"
                value={value.revenueMin}
                onChange={(e) => set("revenueMin", e.target.value)}
              />
            </Field>
            <Field id="revenueMax" label="Revenue to (USD)" error={err("criteria.apollo.revenueMax")}>
              <Input
                id="revenueMax"
                inputMode="numeric"
                value={value.revenueMax}
                onChange={(e) => set("revenueMax", e.target.value)}
              />
            </Field>
          </div>
          <fieldset className="md:col-span-2">
            <legend className="text-[13px] font-medium">Company size (employees)</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {EMPLOYEE_PRESETS.map((p) => {
                const on = value.employeeRanges.some((r) => r.min === p.min);
                return (
                  <button
                    key={p.label}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleRange(p.min, p.max)}
                    className={`rounded-full border px-3 py-1 text-[13px] ${on ? "border-accent bg-accent-soft text-accent" : "border-line-strong text-muted hover:text-ink"}`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-1 text-[13px] text-muted">None selected means any size.</p>
          </fieldset>
        </div>
      </Panel>

      <Panel
        id="relevance"
        title="Relevance check"
        description="Applied to each company's Apollo description, keywords and technologies (whole words only)."
      >
        <div className="grid gap-4 px-4 py-4 md:grid-cols-2">
          <Field
            id="mustMatch"
            label="Must mention"
            error={err("criteria.relevance.mustMatch")}
            hint="e.g. zoho, zoho crm, zoho creator. A company that never mentions them is marked irrelevant."
          >
            <ChipInput id="mustMatch" value={value.mustMatch} onChange={(v) => set("mustMatch", v)} />
          </Field>
          <Field id="minMatches" label="How many of them at least" hint="Counted as different terms.">
            <Input
              id="minMatches"
              type="number"
              min={0}
              max={50}
              value={value.minMatches}
              onChange={(e) => set("minMatches", Math.max(0, Math.min(50, Number(e.target.value) || 0)))}
            />
          </Field>
          <Field
            id="exclude"
            label="Irrelevant if it mentions"
            hint="e.g. staffing, recruitment, training institute."
          >
            <ChipInput id="exclude" value={value.exclude} onChange={(v) => set("exclude", v)} max={100} />
          </Field>
          <div className="flex flex-col gap-2 md:col-span-2">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={value.aiEnabled}
                onChange={(e) => set("aiEnabled", e.target.checked)}
                className="size-4 accent-accent"
              />
              Also check each match with AI (optional)
            </label>
            <p className="text-[13px] text-muted">
              Runs only for companies that pass the keyword check, using your OpenAI settings. Its cost
              appears on the AI Usage page. If the AI check fails, the keyword verdict is kept.
            </p>
            {value.aiEnabled && (
              <Field
                id="idealCompany"
                label="Describe the ideal company"
                error={err("criteria.relevance.ai.idealCompany")}
                hint='e.g. "Certified Zoho partners that implement Zoho CRM and Creator for small businesses".'
              >
                <textarea
                  id="idealCompany"
                  value={value.idealCompany}
                  onChange={(e) => set("idealCompany", e.target.value)}
                  maxLength={2000}
                  rows={3}
                  className="w-full rounded-control border border-line-strong bg-surface px-3 py-2 text-sm"
                />
              </Field>
            )}
          </div>
        </div>
      </Panel>

      <Panel
        id="contacts"
        title="Contacts"
        description="Who to look for at each relevant company. Finding people is free; revealing a work email costs 1 credit per person and is a separate step on the run page."
      >
        <div className="grid gap-4 px-4 py-4 md:grid-cols-2">
          <Field
            id="contactTitles"
            label="Job titles (optional)"
            hint="e.g. ceo, founder, it head, operations manager. Leave empty to use only the seniority levels."
          >
            <ChipInput
              id="contactTitles"
              value={value.contactTitles}
              onChange={(v) => set("contactTitles", v)}
              suggestions={CONTACT_TITLE_SUGGESTIONS}
            />
          </Field>
          <Field
            id="contactsPerCompany"
            label="People per company"
            hint="1-5. Each revealed person costs 1 credit."
          >
            <Input
              id="contactsPerCompany"
              type="number"
              min={1}
              max={5}
              value={value.contactsPerCompany}
              onChange={(e) =>
                set("contactsPerCompany", Math.max(1, Math.min(5, Number(e.target.value) || 1)))
              }
            />
          </Field>
          <fieldset className="md:col-span-2">
            <legend className="text-[13px] font-medium">Seniority</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {SENIORITY_OPTIONS.map((o) => {
                const on = value.contactSeniorities.includes(o.value);
                return (
                  <button
                    key={o.value}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      set(
                        "contactSeniorities",
                        on
                          ? value.contactSeniorities.filter((s) => s !== o.value)
                          : [...value.contactSeniorities, o.value],
                      )
                    }
                    className={`rounded-full border px-3 py-1 text-[13px] ${on ? "border-accent bg-accent-soft text-accent" : "border-line-strong text-muted hover:text-ink"}`}
                  >
                    {o.label}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <label className="flex items-center gap-2 text-sm md:col-span-2">
            <input
              type="checkbox"
              checked={value.contactSimilarTitles}
              onChange={(e) => set("contactSimilarTitles", e.target.checked)}
              className="size-4 accent-accent"
            />
            Include similar job titles (e.g. &quot;managing director&quot; for &quot;director&quot;)
          </label>
        </div>
      </Panel>

      {preview && (
        <div
          role="status"
          className={`rounded-panel border border-line px-4 py-3 text-[13px] ${preview.totalEntries === 0 ? "bg-warning-soft" : "bg-surface"}`}
        >
          {preview.totalEntries === 0 ? (
            <>
              <p className="font-medium">Apollo has 0 companies for these filters.</p>
              <ul className="mt-1 list-disc pl-5 text-muted">
                {preview.hints.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            </>
          ) : (
            <p>
              <strong>Apollo has {new Intl.NumberFormat("en").format(preview.totalEntries)} companies</strong>{" "}
              for these filters (before your relevance check)
              {preview.sample.length > 0 && (
                <>
                  , for example{" "}
                  {preview.sample
                    .map((s) => s.name ?? s.domain)
                    .filter(Boolean)
                    .join(", ")}
                </>
              )}
              .
            </p>
          )}
          <p className="mt-1 text-muted">This test used 1 Apollo credit.</p>
        </div>
      )}

      <div className="flex flex-wrap justify-end gap-3">
        <Button type="button" variant="secondary" disabled={testing} onClick={testFilters}>
          {testing ? "Testing…" : "Test filters (1 credit)"}
        </Button>
        <Button type="button" variant="secondary" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : searchId ? "Save search" : "Create search"}
        </Button>
      </div>
    </form>
  );
}
