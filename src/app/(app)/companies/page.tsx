import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, Panel } from "@/components/ui/panel";
import { Time } from "@/components/ui/time";
import { hasRole } from "@/lib/auth/authorization";
import { requireUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/database/client";
import { formatCount } from "@/lib/ui/format";
import type { CompanySearchCriteria } from "@/modules/company-search/criteria-schema";
import { listSearches } from "@/modules/company-search/service";
import { getProviders } from "@/modules/providers";

export const metadata: Metadata = { title: "Company Leads" };

export default async function CompaniesPage() {
  const { actor } = await requireUser();
  if (!hasRole(actor, "OPERATOR")) notFound();
  const searches = await listSearches(getDb(), actor);
  const apollo = getProviders().companies.checkConfiguration();

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.01em]">Company Leads</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Find companies on Apollo.io with your own categories, keywords and filters, check each one against
            your relevance rules, and export the results to Excel.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" asChild>
            <Link href="/companies/do-not-contact">Do-not-contact list</Link>
          </Button>
          <Button asChild>
            <Link href="/companies/new">New search</Link>
          </Button>
        </div>
      </header>

      {!apollo.configured && (
        <p role="status" className="rounded-panel border border-line bg-warning-soft px-4 py-3 text-[13px]">
          Apollo is not configured ({apollo.message}). Searches can be prepared, but runs fail until the key
          is set. See Integrations.
        </p>
      )}

      <Panel id="searches" title="Searches">
        {searches.length === 0 ? (
          <EmptyState title="No company searches yet">
            Create one, e.g. &quot;Zoho consulting partners in India&quot; with the keyword tag zoho.
          </EmptyState>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <caption className="sr-only">Company searches</caption>
              <thead className="text-muted">
                <tr className="border-b border-line">
                  <th scope="col" className="px-4 py-2 font-medium">
                    Search
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Keywords
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Last run
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Relevant
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Credits
                  </th>
                </tr>
              </thead>
              <tbody>
                {searches.map((s) => {
                  const c = s.criteria as CompanySearchCriteria;
                  const run = s.latestRun;
                  return (
                    <tr key={s.id} className="border-b border-line last:border-0">
                      <td className="px-4 py-2">
                        <Link href={`/companies/${s.id}`} className="font-medium text-accent hover:underline">
                          {s.name}
                        </Link>
                      </td>
                      <td className="max-w-64 truncate px-4 py-2 text-muted">
                        {c.apollo.keywordTags.join(", ") || "–"}
                      </td>
                      <td className="px-4 py-2">
                        {run ? (
                          <Link
                            href={`/companies/runs/${run.id}`}
                            className="flex items-center gap-2 hover:underline"
                          >
                            <StatusBadge status={run.status} />
                            <span className="text-muted">
                              <Time value={run.createdAt} />
                            </span>
                          </Link>
                        ) : (
                          <span className="text-muted">Never run</span>
                        )}
                      </td>
                      <td className="tabular px-4 py-2 text-right">
                        {run ? `${formatCount(run.relevantCount)} / ${formatCount(run.maxResults)}` : "–"}
                      </td>
                      <td className="tabular px-4 py-2 text-right">
                        {run ? formatCount(run.searchCredits + run.enrichCredits) : "–"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
