import type { Metadata } from "next";
import Link from "next/link";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, Panel } from "@/components/ui/panel";
import { Time } from "@/components/ui/time";
import { hasRole } from "@/lib/auth/authorization";
import { requireUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/database/client";
import { formatMicroUsd } from "@/lib/ui/format";
import { getBudget } from "@/modules/proposals/budget";
import { listDrafts } from "@/modules/proposals/drafts";
import { KIND_LABELS } from "@/modules/proposals/templates";
import { getProviders } from "@/modules/providers";

export const metadata: Metadata = { title: "Drafts" };

export default async function DraftsPage() {
  const { actor } = await requireUser();
  const db = getDb();
  const canEdit = hasRole(actor, "OPERATOR");
  const drafts = await listDrafts(db, actor);
  const budget = canEdit ? await getBudget(db) : null;
  const config = getProviders().proposalAi.checkConfiguration();

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.01em]">Drafts</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Proposals, cold e-mails and messages written from your past projects. Copy them and send them
            yourself, then mark each one Sent, Won or Lost.
          </p>
        </div>
        {canEdit && (
          <Button asChild>
            <Link href="/proposals/new">New draft</Link>
          </Button>
        )}
      </header>

      {!config.configured && (
        <p role="status" className="rounded-panel border border-line bg-warning-soft px-4 py-3 text-[13px]">
          OpenAI is not configured ({config.message}). Drafts cannot be written until it is.
        </p>
      )}
      {budget && (
        <p
          role="status"
          className={
            budget.exceeded
              ? "rounded-panel border border-line bg-danger-soft px-4 py-3 text-[13px]"
              : "text-[13px] text-muted"
          }
        >
          AI spend this month: {formatMicroUsd(budget.spentMicroUsd)} of {formatMicroUsd(budget.capMicroUsd)}
          {budget.exceeded && ". The monthly cap is reached, so new drafts and changes are blocked."}
        </p>
      )}

      <Panel id="drafts" title={`Drafts (${drafts.length})`}>
        {drafts.length === 0 ? (
          <EmptyState title="No drafts yet">
            Add your past projects first, then paste a job description or use &quot;Draft proposal&quot; on a
            job.
          </EmptyState>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <caption className="sr-only">Drafts</caption>
              <thead className="text-muted">
                <tr className="border-b border-line">
                  <th scope="col" className="px-4 py-2 font-medium">
                    Draft
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Kind
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Versions
                  </th>
                  {canEdit && (
                    <th scope="col" className="px-4 py-2 text-right font-medium">
                      AI cost
                    </th>
                  )}
                  <th scope="col" className="px-4 py-2 font-medium">
                    Created
                  </th>
                </tr>
              </thead>
              <tbody>
                {drafts.map((d) => (
                  <tr key={d.id} className="border-b border-line last:border-0 align-top">
                    <td className="max-w-md px-4 py-2">
                      <Link href={`/proposals/${d.id}`} className="font-medium hover:underline">
                        {d.sourceTitle ?? "Pasted text"}
                      </Link>
                      <p className="truncate text-muted">{d.preview ?? "Not written yet"}</p>
                    </td>
                    <td className="px-4 py-2 text-muted">{KIND_LABELS[d.kind]}</td>
                    <td className="px-4 py-2">
                      <StatusBadge status={d.status} />
                    </td>
                    <td className="px-4 py-2 text-muted">{d.latestVersion ?? 0}</td>
                    {canEdit && <td className="px-4 py-2 text-right">{formatMicroUsd(d.costMicroUsd)}</td>}
                    <td className="px-4 py-2 text-muted">
                      <Time value={d.createdAt} />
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
