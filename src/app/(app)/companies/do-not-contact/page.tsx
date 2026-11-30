import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SuppressionsManager } from "@/components/companies/suppressions-manager";
import { Panel } from "@/components/ui/panel";
import { hasRole } from "@/lib/auth/authorization";
import { requireUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/database/client";
import { listSuppressions } from "@/modules/company-search/contacts";

export const metadata: Metadata = { title: "Do-not-contact list" };

export default async function DoNotContactPage() {
  const { actor } = await requireUser();
  if (!hasRole(actor, "OPERATOR")) notFound();
  const entries = await listSuppressions(getDb(), actor);
  return (
    <div className="flex flex-col gap-4">
      <header>
        <p className="text-[13px] text-muted">
          <Link href="/companies" className="hover:underline">
            Company Leads
          </Link>
        </p>
        <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.01em]">Do-not-contact list</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          People and companies who should never be contacted: they are not looked up, shown, revealed or
          exported in any of your searches. Add anyone who asks to be removed. A domain blocks everyone at
          that company.
        </p>
      </header>
      <Panel id="do-not-contact" title="Entries">
        <SuppressionsManager entries={JSON.parse(JSON.stringify(entries))} />
      </Panel>
    </div>
  );
}
