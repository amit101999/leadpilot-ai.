"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Field, Select, Textarea } from "@/components/ui/field";
import { EmptyState, Panel } from "@/components/ui/panel";
import { Time } from "@/components/ui/time";
import { ApiError, apiFetch } from "@/lib/http/client";
import { cn } from "@/lib/ui/cn";

interface Citation {
  projectId: string;
  title: string;
  reason: string;
}
export interface VersionView {
  id: string;
  version: number;
  model: string;
  createdAt: string;
  content: { subject: string | null; body: string; questions: string[]; citations: Citation[] };
}
export interface MessageView {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  createdAt: string;
}
export interface DraftView {
  id: string;
  status: string;
  refinementCount: number;
  retrieved: { projectId: string; title: string; similarity: number | null }[];
}

const STATUSES = [
  { value: "DRAFT", label: "Draft" },
  { value: "SENT", label: "Sent" },
  { value: "RESPONDED", label: "Responded" },
  { value: "NO_RESPONSE", label: "No response" },
  { value: "CONVERTED", label: "Converted" },
  { value: "REJECTED", label: "Rejected" },
] as const;

export function DraftWorkspace({
  draft,
  versions,
  messages,
  maxRefinements,
  canEdit,
}: {
  draft: DraftView;
  versions: VersionView[];
  messages: MessageView[];
  maxRefinements: number;
  canEdit: boolean;
}) {
  const router = useRouter();
  const latest = versions.at(-1);
  const [selected, setSelected] = useState<number | null>(null);
  const shown = versions.find((v) => v.version === selected) ?? latest;
  const [request, setRequest] = useState("");
  const [busy, setBusy] = useState<"refine" | "retry" | "status" | null>(null);
  const left = maxRefinements - draft.refinementCount;

  async function setStatus(status: string) {
    setBusy("status");
    try {
      await apiFetch(`/api/proposal-drafts/${draft.id}`, { method: "PATCH", body: { status } });
      router.refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Status could not be changed.");
    } finally {
      setBusy(null);
    }
  }

  async function retry() {
    setBusy("retry");
    try {
      const result = await apiFetch<{ error: string | null }>(`/api/proposal-drafts/${draft.id}/retry`, {
        method: "POST",
      });
      if (result.error) toast.error(`Still failing: ${result.error}`);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not try again.");
    } finally {
      setBusy(null);
    }
  }

  async function refine(event: FormEvent) {
    event.preventDefault();
    setBusy("refine");
    try {
      await apiFetch(`/api/proposal-drafts/${draft.id}/refine`, {
        method: "POST",
        body: { message: request },
      });
      setRequest("");
      setSelected(null);
      router.refresh();
    } catch (err) {
      // The typed request stays in the box so it can be sent again.
      toast.error(err instanceof ApiError ? err.message : "The change could not be made.");
    } finally {
      setBusy(null);
    }
  }

  const fullText = shown
    ? [shown.content.subject && `Subject: ${shown.content.subject}`, shown.content.body]
        .filter(Boolean)
        .join("\n\n")
    : "";

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="flex min-w-0 flex-col gap-4">
        <Panel
          id="draft"
          title={shown ? `Version ${shown.version}${shown === latest ? " (latest)" : ""}` : "No text yet"}
          description={
            shown ? (
              <>
                Written by {shown.model}, <Time value={shown.createdAt} />
              </>
            ) : undefined
          }
          actions={
            shown && (
              <>
                {versions.length > 1 && (
                  <Select
                    aria-label="Show version"
                    value={shown.version}
                    onChange={(e) => setSelected(Number(e.target.value))}
                    className="h-8 w-auto text-[13px]"
                  >
                    {versions.map((v) => (
                      <option key={v.id} value={v.version}>
                        Version {v.version}
                      </option>
                    ))}
                  </Select>
                )}
                <CopyButton value={fullText} label="Copy draft" />
              </>
            )
          }
        >
          {!shown ? (
            <EmptyState
              title="The first version was not written"
              action={
                canEdit && (
                  <Button onClick={retry} disabled={busy !== null}>
                    {busy === "retry" ? "Writing…" : "Try again"}
                  </Button>
                )
              }
            >
              The AI call failed (see the message shown when it happened). The job text is saved, so trying
              again does not need it pasted again.
            </EmptyState>
          ) : (
            <div className="flex flex-col gap-4 px-4 py-4">
              {shown.content.subject && (
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm">
                    <span className="text-muted">Subject: </span>
                    <span className="font-medium">{shown.content.subject}</span>
                  </p>
                  <CopyButton value={shown.content.subject} label="Copy subject" />
                </div>
              )}
              <div className="text-sm leading-relaxed whitespace-pre-wrap">{shown.content.body}</div>
              <p className="text-[13px] text-muted">
                {shown.content.body.split(/\s+/).filter(Boolean).length} words
              </p>
            </div>
          )}
        </Panel>

        {shown && shown.content.questions.length > 0 && (
          <Panel
            id="questions"
            title="Questions to ask the client"
            actions={
              <CopyButton
                value={shown.content.questions.map((q) => `- ${q}`).join("\n")}
                label="Copy questions"
              />
            }
          >
            <ul className="list-disc px-8 py-3 text-sm">
              {shown.content.questions.map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ul>
          </Panel>
        )}

        {shown && (
          <Panel id="citations" title="Projects this version relies on">
            {shown.content.citations.length === 0 ? (
              <EmptyState title="No project cited">
                None of the retrieved projects fit, so the draft makes no claims from past work.
              </EmptyState>
            ) : (
              <ul className="flex flex-col divide-y divide-line">
                {shown.content.citations.map((c) => (
                  <li key={c.projectId} className="px-4 py-2 text-[13px]">
                    <p className="font-medium">{c.title}</p>
                    <p className="text-muted">{c.reason}</p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <Panel id="status" title="Status">
          <div className="flex flex-wrap items-center gap-2 px-4 py-3">
            {canEdit ? (
              STATUSES.map((s) => (
                <Button
                  key={s.value}
                  size="sm"
                  variant={draft.status === s.value ? "primary" : "secondary"}
                  aria-pressed={draft.status === s.value}
                  disabled={busy !== null}
                  onClick={() => draft.status !== s.value && setStatus(s.value)}
                >
                  {s.label}
                </Button>
              ))
            ) : (
              <StatusBadge status={draft.status} />
            )}
          </div>
        </Panel>

        <Panel
          id="chat"
          title="Ask for changes"
          description={
            latest
              ? `${Math.max(0, left)} of ${maxRefinements} changes left`
              : "Available once a version exists"
          }
        >
          <div className="flex flex-col gap-3 px-4 py-3">
            {messages.length === 0 ? (
              <p className="text-[13px] text-muted">
                For example: &quot;make it shorter&quot;, &quot;more technical&quot;, or name another past
                project to use it.
              </p>
            ) : (
              <ol className="flex flex-col gap-2" aria-label="Conversation">
                {messages.map((m) => (
                  <li
                    key={m.id}
                    className={cn(
                      "max-w-[90%] rounded-panel px-3 py-2 text-[13px] whitespace-pre-wrap",
                      m.role === "USER" ? "self-end bg-accent-soft" : "self-start bg-sunken",
                    )}
                  >
                    <span className="sr-only">{m.role === "USER" ? "You: " : "AI: "}</span>
                    {m.content}
                  </li>
                ))}
              </ol>
            )}
            {canEdit && latest && left > 0 && (
              <form onSubmit={refine} className="flex flex-col gap-2" noValidate>
                <Field id="refine" label="Your request">
                  <Textarea
                    id="refine"
                    value={request}
                    onChange={(e) => setRequest(e.target.value)}
                    className="min-h-20"
                    maxLength={2000}
                    disabled={busy !== null}
                  />
                </Field>
                <div>
                  <Button type="submit" size="sm" disabled={busy !== null || request.trim().length < 2}>
                    {busy === "refine" ? "Rewriting…" : "Send"}
                  </Button>
                </div>
              </form>
            )}
            {latest && left <= 0 && (
              <p className="text-[13px] text-muted">
                This draft reached its change limit. Start a new draft.
              </p>
            )}
          </div>
        </Panel>

        <Panel id="retrieved" title="Projects picked for this job" description="Closest first, by meaning">
          {draft.retrieved.length === 0 ? (
            <EmptyState title="None yet" />
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {draft.retrieved.map((r) => (
                <li key={r.projectId} className="flex justify-between gap-2 px-4 py-2 text-[13px]">
                  <span>{r.title}</span>
                  <span className="text-muted">
                    {r.similarity === null ? "named in chat" : `${Math.round(r.similarity * 100)}% match`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
