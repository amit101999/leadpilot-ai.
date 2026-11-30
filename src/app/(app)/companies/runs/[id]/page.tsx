import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RunProgress, type RunView } from "@/components/companies/run-progress";
import { hasRole } from "@/lib/auth/authorization";
import { requireUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/database/client";
import { AppError } from "@/lib/http/errors";
import { uuidParam } from "@/lib/validation/common";
import { companySearchCriteriaSchema } from "@/modules/company-search/criteria-schema";
import { zeroResultHints } from "@/modules/company-search/diagnostics";
import { getRun, toRunView } from "@/modules/company-search/service";

export const metadata: Metadata = { title: "Company search run" };

export default async function CompanyRunPage({ params }: { params: Promise<{ id: string }> }) {
  const { actor } = await requireUser();
  if (!hasRole(actor, "OPERATOR")) notFound();
  const id = uuidParam.safeParse((await params).id);
  if (!id.success) notFound();
  const { run, search } = await getRun(getDb(), actor, id.data).catch((error: unknown) => {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  });
  const criteria = companySearchCriteriaSchema.parse(run.criteriaSnapshot);
  // Plain JSON for the client component (dates as ISO strings).
  const initial = JSON.parse(JSON.stringify({ ...toRunView(run), searchName: search.name })) as RunView;

  return (
    <div className="flex flex-col gap-4">
      <header>
        <p className="text-[13px] text-muted">
          <Link href="/companies" className="hover:underline">
            Company Leads
          </Link>{" "}
          ·{" "}
          <Link href={`/companies/${search.id}`} className="hover:underline">
            {search.name}
          </Link>
        </p>
        <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.01em]">Search run</h1>
      </header>
      <RunProgress initial={initial} zeroHints={zeroResultHints(criteria)} />
    </div>
  );
}
