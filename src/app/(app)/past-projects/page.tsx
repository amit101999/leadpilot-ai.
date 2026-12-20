import type { Metadata } from "next";
import Link from "next/link";
import { IndexButton } from "@/components/proposals/index-button";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, Panel } from "@/components/ui/panel";
import { Time } from "@/components/ui/time";
import { hasRole } from "@/lib/auth/authorization";
import { requireUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/database/client";
import { listProjects } from "@/modules/proposals/projects";
import { getProviders } from "@/modules/providers";

export const metadata: Metadata = { title: "Past Projects" };

export default async function PastProjectsPage() {
  const { actor } = await requireUser();
  const canEdit = hasRole(actor, "OPERATOR");
  const ai = getProviders().proposalAi;
  const projects = await listProjects(getDb(), actor, ai.embeddingModel);
  const needsIndex = projects.some((p) => p.indexState !== "INDEXED");

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.01em]">Past Projects</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            The work your drafts can cite. Each project is embedded with {ai.embeddingModel} so the closest
            ones are picked for every job. Projects are never deleted; edit them to keep them accurate.
          </p>
        </div>
        {canEdit && (
          <div className="flex gap-2">
            {needsIndex && <IndexButton />}
            <Button asChild>
              <Link href="/past-projects/new">Add project</Link>
            </Button>
          </div>
        )}
      </header>

      <Panel id="projects" title={`Projects (${projects.length})`}>
        {projects.length === 0 ? (
          <EmptyState title="No past projects yet">
            Add the projects you have delivered: what the client needed, what you built and the result. Drafts
            cite only these.
          </EmptyState>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <caption className="sr-only">Past projects</caption>
              <thead className="text-muted">
                <tr className="border-b border-line">
                  <th scope="col" className="px-4 py-2 font-medium">
                    Project
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Industry
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Stack
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Index
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Updated
                  </th>
                </tr>
              </thead>
              <tbody>
                {projects.map((p) => (
                  <tr key={p.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-2 font-medium">
                      {canEdit ? (
                        <Link href={`/past-projects/${p.id}`} className="hover:underline">
                          {p.title}
                        </Link>
                      ) : (
                        p.title
                      )}
                    </td>
                    <td className="px-4 py-2 text-muted">{p.industry ?? "–"}</td>
                    <td className="px-4 py-2 text-muted">{p.stack.slice(0, 5).join(", ") || "–"}</td>
                    <td className="px-4 py-2">
                      <StatusBadge status={p.indexState} />
                    </td>
                    <td className="px-4 py-2 text-muted">
                      <Time value={p.updatedAt} />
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
