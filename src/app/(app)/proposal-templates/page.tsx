import type { Metadata } from "next";
import { TemplateEditor } from "@/components/proposals/template-editor";
import { Panel } from "@/components/ui/panel";
import { hasRole } from "@/lib/auth/authorization";
import { requireUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/database/client";
import { KIND_LABELS, listTemplates } from "@/modules/proposals/templates";

export const metadata: Metadata = { title: "Templates" };

export default async function TemplatesPage() {
  const { actor } = await requireUser();
  const templates = await listTemplates(getDb(), actor);
  const canEdit = hasRole(actor, "OPERATOR");
  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.01em]">Templates</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Your house format for each kind of draft. These are starter templates: replace the structure and add
          an example once you have your own format. Changes apply to the next draft or chat message.
        </p>
      </header>
      {templates.map((t) => (
        <Panel key={t.kind} id={`template-${t.kind}`} title={KIND_LABELS[t.kind]}>
          <TemplateEditor
            canEdit={canEdit}
            template={{
              kind: t.kind,
              name: t.name,
              instructions: t.instructions,
              example: t.example,
              minWords: t.minWords,
              maxWords: t.maxWords,
              signature: t.signature,
            }}
          />
        </Panel>
      ))}
    </div>
  );
}
