import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SearchEditor } from "@/components/companies/search-editor";
import { toFormValue } from "@/components/companies/search-form-value";
import { hasRole } from "@/lib/auth/authorization";
import { requireUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/database/client";
import { AppError } from "@/lib/http/errors";
import { uuidParam } from "@/lib/validation/common";
import { getSearch } from "@/modules/company-search/service";

export const metadata: Metadata = { title: "Edit company search" };

export default async function EditCompanySearchPage({ params }: { params: Promise<{ id: string }> }) {
  const { actor } = await requireUser();
  if (!hasRole(actor, "OPERATOR")) notFound();
  const id = uuidParam.safeParse((await params).id);
  if (!id.success) notFound();
  const search = await getSearch(getDb(), actor, id.data).catch((error: unknown) => {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  });
  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.01em]">Edit: {search.name}</h1>
        <p className="mt-1 text-sm text-muted">
          Changes apply to future runs; past runs keep their own criteria.
        </p>
      </header>
      <SearchEditor searchId={search.id} initial={toFormValue(search)} />
    </div>
  );
}
