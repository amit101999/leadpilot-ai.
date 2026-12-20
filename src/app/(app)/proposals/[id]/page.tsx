import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DraftWorkspace } from "@/components/proposals/draft-workspace";
import { Panel } from "@/components/ui/panel";
import { Time } from "@/components/ui/time";
import { hasRole } from "@/lib/auth/authorization";
import { requireUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/database/client";
import { AppError } from "@/lib/http/errors";
import { formatMicroUsd } from "@/lib/ui/format";
import { uuidParam } from "@/lib/validation/common";
import { getDraft } from "@/modules/proposals/drafts";
import { KIND_LABELS } from "@/modules/proposals/templates";

export const metadata: Metadata = { title: "Draft" };

export default async function DraftPage({ params }: { params: Promise<{ id: string }> }) {
  const { actor } = await requireUser();
  const id = uuidParam.safeParse((await params).id);
  if (!id.success) notFound();
  const data = await getDraft(getDb(), actor, id.data).catch((error: unknown) => {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  });
  const { draft } = data;
  const canSeeCost = hasRole(actor, "OPERATOR");

  return (
    <div className="flex flex-col gap-4">
      <header>
        <p className="text-sm text-muted">
          <Link href="/proposals" className="hover:text-ink hover:underline">
            Drafts
          </Link>
        </p>
        <h1 className="text-2xl leading-tight font-semibold">
          {KIND_LABELS[draft.kind]}: {draft.sourceTitle ?? "pasted text"}
        </h1>
        <p className="mt-1 text-sm text-muted">
          Created <Time value={draft.createdAt} />
          {draft.jobId && (
            <>
              {" · "}
              <Link href={`/jobs/${draft.jobId}`} className="hover:text-ink hover:underline">
                Open the job
              </Link>
            </>
          )}
          {canSeeCost && (
            <>
              {" · "}AI cost {formatMicroUsd(data.cost.costMicroUsd)} over {data.cost.calls} call(s)
              {data.cost.unpricedCalls > 0 && ` (${data.cost.unpricedCalls} with no known price)`}
            </>
          )}
        </p>
      </header>

      <DraftWorkspace
        canEdit={hasRole(actor, "OPERATOR")}
        maxRefinements={data.maxRefinements}
        draft={{
          id: draft.id,
          status: draft.status,
          refinementCount: draft.refinementCount,
          retrieved: draft.retrieved,
        }}
        versions={data.versions.map((v) => ({
          id: v.id,
          version: v.version,
          model: v.model,
          createdAt: v.createdAt.toISOString(),
          content: v.content,
        }))}
        messages={data.messages.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          createdAt: m.createdAt.toISOString(),
        }))}
      />

      <Panel id="source" title="Source text" description="Copied when the draft was created">
        <details className="px-4 py-3 text-[13px]">
          <summary className="cursor-pointer text-muted">Show</summary>
          <div className="mt-2 whitespace-pre-wrap">{draft.sourceText}</div>
        </details>
      </Panel>
    </div>
  );
}
