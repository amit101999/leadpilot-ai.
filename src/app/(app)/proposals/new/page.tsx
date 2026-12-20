import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DraftForm } from "@/components/proposals/draft-form";
import { Panel } from "@/components/ui/panel";
import { hasRole } from "@/lib/auth/authorization";
import { requireUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/database/client";
import { AppError } from "@/lib/http/errors";
import { uuidParam } from "@/lib/validation/common";
import { getJobDetail } from "@/modules/jobs/queries";

export const metadata: Metadata = { title: "New draft" };

export default async function NewDraftPage({ searchParams }: { searchParams: Promise<{ jobId?: string }> }) {
  const { actor } = await requireUser();
  if (!hasRole(actor, "OPERATOR")) notFound();
  const { jobId } = await searchParams;
  let job: { id: string; title: string } | null = null;
  if (jobId) {
    const id = uuidParam.safeParse(jobId);
    if (!id.success) notFound();
    const detail = await getJobDetail(getDb(), actor, id.data).catch((error: unknown) => {
      if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
      throw error;
    });
    job = { id: id.data, title: String(detail.job.title) };
  }
  return (
    <div className="flex flex-col gap-4">
      <header>
        <p className="text-sm text-muted">
          <Link href="/proposals" className="hover:text-ink hover:underline">
            Drafts
          </Link>
        </p>
        <h1 className="text-2xl leading-tight font-semibold">New draft</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          The closest past projects are picked automatically and the draft follows your template. You can then
          ask for changes in the chat under it.
        </p>
      </header>
      <Panel>
        <DraftForm job={job} />
      </Panel>
    </div>
  );
}
