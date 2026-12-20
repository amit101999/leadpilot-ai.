import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EMPTY_PROJECT, ProjectForm } from "@/components/proposals/project-form";
import { Panel } from "@/components/ui/panel";
import { hasRole } from "@/lib/auth/authorization";
import { requireUser } from "@/lib/auth/current-user";

export const metadata: Metadata = { title: "Add past project" };

export default async function NewProjectPage() {
  const { actor } = await requireUser();
  if (!hasRole(actor, "OPERATOR")) notFound();
  return (
    <div className="flex flex-col gap-4">
      <header>
        <p className="text-sm text-muted">
          <Link href="/past-projects" className="hover:text-ink hover:underline">
            Past Projects
          </Link>
        </p>
        <h1 className="text-2xl leading-tight font-semibold">Add past project</h1>
      </header>
      <Panel>
        <ProjectForm initial={EMPTY_PROJECT} />
      </Panel>
    </div>
  );
}
