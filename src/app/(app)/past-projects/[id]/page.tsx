import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProjectForm } from "@/components/proposals/project-form";
import { Panel } from "@/components/ui/panel";
import { hasRole } from "@/lib/auth/authorization";
import { requireUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/database/client";
import { AppError } from "@/lib/http/errors";
import { uuidParam } from "@/lib/validation/common";
import { getProject } from "@/modules/proposals/projects";

export const metadata: Metadata = { title: "Edit past project" };

export default async function EditProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { actor } = await requireUser();
  if (!hasRole(actor, "OPERATOR")) notFound();
  const id = uuidParam.safeParse((await params).id);
  if (!id.success) notFound();
  const project = await getProject(getDb(), actor, id.data).catch((error: unknown) => {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  });
  return (
    <div className="flex flex-col gap-4">
      <header>
        <p className="text-sm text-muted">
          <Link href="/past-projects" className="hover:text-ink hover:underline">
            Past Projects
          </Link>
        </p>
        <h1 className="text-2xl leading-tight font-semibold">{project.title}</h1>
      </header>
      <Panel>
        <ProjectForm
          projectId={project.id}
          initial={{
            title: project.title,
            industry: project.industry ?? "",
            problem: project.problem,
            solution: project.solution,
            outcomes: project.outcomes ?? "",
            duration: project.duration ?? "",
            stack: project.stack,
            tags: project.tags,
            links: project.links,
          }}
        />
      </Panel>
    </div>
  );
}
