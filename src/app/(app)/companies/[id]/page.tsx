import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RunLauncher } from "@/components/companies/run-launcher";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, Panel } from "@/components/ui/panel";
import { Time } from "@/components/ui/time";
import { hasRole } from "@/lib/auth/authorization";
import { requireUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/database/client";
import { AppError } from "@/lib/http/errors";
import { formatCount } from "@/lib/ui/format";
import { uuidParam } from "@/lib/validation/common";
import type { CompanySearchCriteria } from "@/modules/company-search/criteria-schema";
import { getSearch, listRuns } from "@/modules/company-search/service";
import { getProviders } from "@/modules/providers";

export const metadata: Metadata = { title: "Company search" };

function Summary({ label, values }: { label: string; values: string[] }) {
  if (values.length === 0) return null;
  return (
    <div>
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="text-sm">{values.join(", ")}</dd>
    </div>
  );
}

export default async function CompanySearchPage({ params }: { params: Promise<{ id: string }> }) {
  const { actor } = await requireUser();
  if (!hasRole(actor, "OPERATOR")) notFound();
  const id = uuidParam.safeParse((await params).id);
  if (!id.success) notFound();
  const db = getDb();
  const search = await getSearch(db, actor, id.data).catch((error: unknown) => {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  });
  const runs = await listRuns(db, actor, search.id);
  const c = search.criteria as CompanySearchCriteria;
  const active = runs.find((r) => ["QUEUED", "RUNNING", "PAUSED"].includes(r.status));
  const apollo = getProviders().companies.checkConfiguration();

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] text-muted">
            <Link href="/companies" className="hover:underline">
              Company Leads
            </Link>
          </p>
          <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.01em]">{search.name}</h1>
          {search.description && <p className="mt-1 text-sm text-muted">{search.description}</p>}
        </div>
        <Button variant="secondary" asChild>
          <Link href={`/companies/${search.id}/edit`}>Edit search</Link>
        </Button>
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel id="criteria" title="What it looks for">
          <dl className="grid gap-3 px-4 py-4">
            <Summary label="Apollo keyword tags" values={c.apollo.keywordTags} />
            <Summary label="Excluded tags" values={c.apollo.excludeKeywordTags} />
            <Summary label="HQ locations" values={c.apollo.locations} />
            <Summary label="Excluded locations" values={c.apollo.excludeLocations} />
            <Summary label="Industries" values={c.apollo.industries} />
            <Summary label="Technologies" values={c.apollo.technologies} />
            <Summary
              label="Company size"
              values={c.apollo.employeeRanges.map((r) =>
                r.max >= 10_000_000 ? `${r.min}+` : `${r.min}-${r.max}`,
              )}
            />
            <Summary
              label="Must mention"
              values={
                c.relevance.mustMatch.length
                  ? [`${c.relevance.mustMatch.join(", ")} (at least ${c.relevance.minMatches})`]
                  : []
              }
            />
            <Summary label="Irrelevant if it mentions" values={c.relevance.exclude} />
            <Summary
              label="AI check"
              values={c.relevance.ai?.enabled ? [`On: ${c.relevance.ai.idealCompany}`] : []}
            />
          </dl>
        </Panel>
        <Panel id="run" title="Run this search">
          <RunLauncher
            searchId={search.id}
            defaultMaxResults={search.defaultMaxResults}
            defaultMaxCredits={search.defaultMaxCredits}
            disabled={
              search.archivedAt
                ? "This search is archived."
                : active
                  ? "A run of this search is still active. Open it below to pause, resume or stop it."
                  : !apollo.configured
                    ? `Apollo is not configured (${apollo.message}).`
                    : undefined
            }
          />
        </Panel>
      </div>

      <Panel
        id="runs"
        title="Run history"
        description="Each run keeps the criteria and limits it started with."
      >
        {runs.length === 0 ? (
          <EmptyState title="Not run yet" />
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <caption className="sr-only">Runs of this search</caption>
              <thead className="text-muted">
                <tr className="border-b border-line">
                  <th scope="col" className="px-4 py-2 font-medium">
                    Started
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Relevant / target
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Not relevant
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Credits
                  </th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-2">
                      <Link
                        href={`/companies/runs/${r.id}`}
                        className="font-medium text-accent hover:underline"
                      >
                        <Time value={r.createdAt} />
                      </Link>
                    </td>
                    <td className="px-4 py-2">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="tabular px-4 py-2 text-right">
                      {formatCount(r.relevantCount)} / {formatCount(r.maxResults)}
                    </td>
                    <td className="tabular px-4 py-2 text-right">{formatCount(r.irrelevantCount)}</td>
                    <td className="tabular px-4 py-2 text-right">
                      {formatCount(r.creditsUsed)} / {formatCount(r.maxCredits)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
