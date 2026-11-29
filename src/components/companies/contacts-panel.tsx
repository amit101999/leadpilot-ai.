"use client";

import { ExternalLink } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, Panel } from "@/components/ui/panel";
import { ApiError, apiFetch } from "@/lib/http/client";
import { isSafeLinkHref } from "@/lib/security/url";

interface Person {
  contactId: string;
  companyName: string | null;
  companyDomain: string | null;
  firstName: string | null;
  lastName: string | null;
  revealed: boolean;
  title: string | null;
  hasEmail: boolean;
  email: string | null;
  emailStatus: string | null;
  linkedinUrl: string | null;
  city: string | null;
  country: string | null;
}

interface ContactsData {
  status: "IDLE" | "FINDING" | "FOUND" | "REVEALING" | "DONE" | "FAILED";
  error: string | null;
  found: number;
  revealed: number;
  credits: number;
  people: Person[];
}

const BUSY = new Set(["FINDING", "REVEALING"]);

function statusTone(status: string | null): BadgeTone {
  if (!status) return "neutral";
  if (status === "verified") return "success";
  if (status.startsWith("likely")) return "accent";
  if (status === "unverified" || status === "guessed") return "warning";
  return "danger";
}

/**
 * People at the run's relevant companies. Finding is free (Apollo people search); revealing a work email costs
 * 1 Apollo credit per person and only happens for the people you choose, with the cost shown first.
 */
export function ContactsPanel({ runId, runFinished }: { runId: string; runFinished: boolean }) {
  const [data, setData] = useState<ContactsData | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busyAction, setBusyAction] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await apiFetch<ContactsData>(`/api/company-search-runs/${runId}/contacts`));
    } catch {
      // Keep what is shown; the next refresh tries again.
    }
  }, [runId]);

  // Polling restarts when a job starts (after Find or Reveal) and stops once it settles.
  const jobRunning = data ? BUSY.has(data.status) : false;

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      if (stopped) return;
      try {
        const next = await apiFetch<ContactsData>(`/api/company-search-runs/${runId}/contacts`);
        if (stopped) return;
        setData(next);
        if (BUSY.has(next.status)) timer = setTimeout(tick, 2000);
      } catch {
        if (!stopped) timer = setTimeout(tick, 4000);
      }
    };
    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [runId, jobRunning]);

  async function act(path: string, body?: unknown, done?: string) {
    setBusyAction(true);
    try {
      await apiFetch(path, { method: "POST", body: body ?? {} });
      if (done) toast.success(done);
      setSelected(new Set());
      await load();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "The action could not be completed.");
    } finally {
      setBusyAction(false);
    }
  }

  async function remove(person: Person) {
    setBusyAction(true);
    try {
      await apiFetch(`/api/company-search-runs/${runId}/contacts/${person.contactId}`, { method: "DELETE" });
      toast.success("Person deleted");
      await load();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "The person could not be deleted.");
    } finally {
      setBusyAction(false);
    }
  }

  async function doNotContact(person: Person) {
    // Only a revealed address: blocking a whole company is done on the do-not-contact page, on purpose.
    const value = person.email;
    if (!value) return;
    setBusyAction(true);
    try {
      await apiFetch("/api/contact-suppressions", {
        method: "POST",
        body: { value, reason: "Marked from a run" },
      });
      toast.success(`${value} added to your do-not-contact list`);
      await load();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Could not add to the do-not-contact list.");
    } finally {
      setBusyAction(false);
    }
  }

  const people = data?.people ?? [];
  const revealable = people.filter((p) => !p.revealed && p.hasEmail);
  const busy = data ? BUSY.has(data.status) : false;
  const selectedCount = [...selected].filter((id) => revealable.some((p) => p.contactId === id)).length;

  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <Panel
      id="contacts"
      title="Contacts"
      description="Decision-makers at the relevant companies, from Apollo. Finding is free; revealing a work email costs 1 credit per person."
      actions={
        data && (
          <span className="text-[13px] text-muted" role="status">
            {data.found} found · {data.revealed} revealed · {data.credits} credits used
          </span>
        )
      }
    >
      <div className="flex flex-col gap-3 px-4 py-4">
        {!runFinished ? (
          <p className="text-[13px] text-muted">Contacts can be found once the run has finished.</p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={people.length > 0 ? "secondary" : "primary"}
              disabled={busy || busyAction}
              onClick={() => act(`/api/company-search-runs/${runId}/contacts/find`, {}, "Finding contacts…")}
            >
              {data?.status === "FINDING"
                ? "Finding…"
                : people.length > 0
                  ? "Search again (free)"
                  : "Find contacts (free)"}
            </Button>
            {revealable.length > 0 && (
              <>
                <Button
                  size="sm"
                  disabled={busy || busyAction || selectedCount === 0}
                  onClick={() =>
                    act(
                      `/api/company-search-runs/${runId}/contacts/reveal`,
                      { contactIds: [...selected], maxCredits: selectedCount },
                      `Revealing ${selectedCount}…`,
                    )
                  }
                >
                  Reveal {selectedCount} selected ({selectedCount} credit{selectedCount === 1 ? "" : "s"})
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy || busyAction}
                  onClick={() =>
                    act(
                      `/api/company-search-runs/${runId}/contacts/reveal`,
                      { maxCredits: revealable.length },
                      `Revealing ${revealable.length}…`,
                    )
                  }
                >
                  Reveal all with email ({revealable.length} credits)
                </Button>
              </>
            )}
            {data?.status === "REVEALING" && <span className="text-[13px] text-muted">Revealing…</span>}
          </div>
        )}
        {data?.error && (
          <p role="alert" className="rounded-panel border border-line bg-warning-soft px-3 py-2 text-[13px]">
            {data.error}
          </p>
        )}
      </div>

      {people.length === 0 ? (
        <EmptyState
          title={
            data?.status === "FOUND" ? "Apollo has no matching people at these companies" : "No contacts yet"
          }
        >
          {data?.status === "FOUND"
            ? "Try other job titles or seniority levels in the search's Contacts settings."
            : "Find contacts to see who works at each relevant company."}
        </EmptyState>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <caption className="sr-only">Contacts at the relevant companies</caption>
            <thead className="text-muted">
              <tr className="border-b border-line">
                <th scope="col" className="w-8 px-4 py-2">
                  <span className="sr-only">Select</span>
                </th>
                <th scope="col" className="px-4 py-2 font-medium">
                  Person
                </th>
                <th scope="col" className="px-4 py-2 font-medium">
                  Company
                </th>
                <th scope="col" className="px-4 py-2 font-medium">
                  Email
                </th>
                <th scope="col" className="px-4 py-2 font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {people.map((p) => {
                const name = [p.firstName, p.lastName].filter(Boolean).join(" ") || "Unnamed";
                const canPick = !p.revealed && p.hasEmail;
                return (
                  <tr key={p.contactId} className="border-b border-line align-top last:border-0">
                    <td className="px-4 py-2">
                      {canPick && (
                        <input
                          type="checkbox"
                          aria-label={`Select ${name}`}
                          checked={selected.has(p.contactId)}
                          onChange={() => toggle(p.contactId)}
                          className="size-4 accent-accent"
                        />
                      )}
                    </td>
                    <td className="px-4 py-2">
                      <div className="flex items-center gap-2 font-medium">
                        {name}
                        {p.linkedinUrl && isSafeLinkHref(p.linkedinUrl) && (
                          <a
                            href={p.linkedinUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-muted hover:text-ink"
                            aria-label={`LinkedIn profile of ${name}`}
                          >
                            <ExternalLink className="size-3.5" />
                          </a>
                        )}
                      </div>
                      <p className="text-muted">{p.title ?? "–"}</p>
                    </td>
                    <td className="px-4 py-2 text-muted">{p.companyName ?? p.companyDomain ?? "–"}</td>
                    <td className="px-4 py-2">
                      {p.revealed ? (
                        p.email ? (
                          <span className="flex flex-wrap items-center gap-1.5">
                            <a href={`mailto:${p.email}`} className="text-accent hover:underline">
                              {p.email}
                            </a>
                            {p.emailStatus && <Badge tone={statusTone(p.emailStatus)}>{p.emailStatus}</Badge>}
                          </span>
                        ) : (
                          <span className="text-muted">Apollo returned no email</span>
                        )
                      ) : p.hasEmail ? (
                        <span className="text-muted">Available (1 credit)</span>
                      ) : (
                        <span className="text-muted">Not in Apollo</span>
                      )}
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap">
                      <div className="flex gap-1">
                        {p.email && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busyAction}
                            onClick={() => doNotContact(p)}
                          >
                            Do not contact
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" disabled={busyAction} onClick={() => remove(p)}>
                          Delete
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
