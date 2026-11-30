import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SearchEditor } from "@/components/companies/search-editor";
import { EMPTY_SEARCH } from "@/components/companies/search-form-value";
import { hasRole } from "@/lib/auth/authorization";
import { requireUser } from "@/lib/auth/current-user";

export const metadata: Metadata = { title: "New company search" };

export default async function NewCompanySearchPage() {
  const { actor } = await requireUser();
  if (!hasRole(actor, "OPERATOR")) notFound();
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.01em]">New company search</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Define what kind of companies you want. Apollo filters keep the search cheap; the relevance check
          makes sure each company really matches.
        </p>
      </header>
      <SearchEditor initial={EMPTY_SEARCH} />
    </div>
  );
}
