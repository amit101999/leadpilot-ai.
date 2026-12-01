"use client";

import { CloudDownload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Time } from "@/components/ui/time";
import { ApiError, apiFetch } from "@/lib/http/client";
import { cn } from "@/lib/ui/cn";

type FetchStatus = "REQUESTED" | "FETCHING" | "DONE" | "FAILED";

/** The server's FetchState as it arrives in the browser (dates may be strings after JSON). */
export interface FetchStateView {
  canFetch: boolean;
  reason: string | null;
  nextAllowedAt: Date | string | null;
  latest: {
    id: string;
    status: FetchStatus;
    createdAt: Date | string;
    finishedAt: Date | string | null;
    fireError: string | null;
    sessionUrl: string | null;
    runId: string | null;
    error: string | null;
  } | null;
}

const STATUS: Record<FetchStatus, { label: string; tone: BadgeTone }> = {
  REQUESTED: { label: "Requested", tone: "neutral" },
  FETCHING: { label: "Fetching", tone: "accent" },
  DONE: { label: "Fetched", tone: "success" },
  FAILED: { label: "Fetch failed", tone: "danger" },
};

const POLL_MS = 4000;
const isOpen = (state: FetchStateView) =>
  state.latest?.status === "REQUESTED" || state.latest?.status === "FETCHING";

/**
 * "Fetch jobs": asks the Claude sync agent to fetch this profile's new Upwork jobs now, then follows the
 * request (polling while it is open) until it is fetched or failed.
 */
export function FetchJobsButton({
  profileId,
  initial,
  size = "sm",
  align = "start",
}: {
  profileId: string;
  initial: FetchStateView;
  size?: "sm" | "md";
  /** "end": right-aligned from the lg breakpoint, for an action column on the right of a row. */
  align?: "start" | "end";
}) {
  const router = useRouter();
  const [state, setState] = useState(initial);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      setState(await apiFetch<FetchStateView>(`/api/profiles/${profileId}/fetch`));
    } catch {
      // A failed poll is retried on the next tick; the last known state stays on screen.
    }
  }, [profileId]);

  const open = isOpen(state);
  useEffect(() => {
    if (!open) return;
    const timer = setInterval(reload, POLL_MS);
    return () => clearInterval(timer);
  }, [open, reload]);

  // Show the new run and sync time once a fetch ends while the page is open.
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open) router.refresh();
    wasOpen.current = open;
  }, [open, router]);

  // The server says when the 10-minute pause ends; ask again then so the button comes back by itself.
  const nextAllowedAt = state.nextAllowedAt ? new Date(state.nextAllowedAt).getTime() : null;
  useEffect(() => {
    if (nextAllowedAt === null) return;
    const timer = setTimeout(reload, Math.max(0, nextAllowedAt - Date.now()) + 1000);
    return () => clearTimeout(timer);
  }, [nextAllowedAt, reload]);

  async function fetchNow() {
    setBusy(true);
    try {
      await apiFetch(`/api/profiles/${profileId}/fetch`, { method: "POST", body: {} });
      toast.success("Fetch requested. Claude will search Upwork for this profile.");
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "The fetch could not be requested.");
    } finally {
      await reload();
      setBusy(false);
    }
  }

  const cooldown = nextAllowedAt !== null;
  const disabled = busy || !state.canFetch || cooldown;
  const latest = state.latest;

  return (
    <div className={cn("flex w-full flex-col items-start gap-1.5", align === "end" && "lg:items-end")}>
      <Button
        size={size}
        disabled={disabled}
        onClick={fetchNow}
        title={state.reason ?? (cooldown ? "One fetch per profile every 10 minutes" : undefined)}
      >
        <CloudDownload />
        {busy ? "Requesting…" : "Fetch jobs"}
      </Button>
      <div
        className={cn(
          "flex max-w-sm flex-wrap items-center gap-1.5 text-[13px] text-muted",
          align === "end" && "lg:justify-end lg:text-right",
        )}
        aria-live="polite"
      >
        {latest && <Badge tone={STATUS[latest.status].tone}>{STATUS[latest.status].label}</Badge>}
        {latest && <StatusText latest={latest} />}
        {!state.canFetch && state.reason && !open && <span>{state.reason}</span>}
        {state.canFetch && cooldown && !open && (
          <span>
            Next fetch after <Time value={state.nextAllowedAt} />
          </span>
        )}
      </div>
    </div>
  );
}

function StatusText({ latest }: { latest: NonNullable<FetchStateView["latest"]> }) {
  const session = latest.sessionUrl && (
    <a href={latest.sessionUrl} target="_blank" rel="noreferrer" className="text-accent hover:underline">
      Claude session
    </a>
  );
  switch (latest.status) {
    case "REQUESTED":
      return (
        <span>
          {latest.fireError
            ? `Claude could not be started right away (${latest.fireError}); its next hourly run will pick this up.`
            : "Waiting for Claude to start…"}{" "}
          {session}
        </span>
      );
    case "FETCHING":
      return <span>Claude is fetching jobs from Upwork… {session}</span>;
    case "DONE":
      return (
        <span>
          <Time value={latest.finishedAt} />
          {latest.error && ` (partial: ${latest.error})`}{" "}
          {latest.runId ? (
            <Link href={`/history/${latest.runId}`} className="text-accent hover:underline">
              View run
            </Link>
          ) : (
            "No new jobs"
          )}
        </span>
      );
    case "FAILED":
      return (
        <span>
          {latest.error ?? "The fetch failed"} {session}
        </span>
      );
  }
}
