"use client";

import { useId, useState } from "react";
import { Label, Select } from "@/components/ui/field";
import { FetchJobsButton, type FetchStateView } from "./fetch-jobs-button";

/** Profile picker plus "Fetch jobs" (Dashboard): fetch any of your profiles' new Upwork jobs now. */
export function FetchLauncher({
  profiles,
  selectedId,
  states,
}: {
  profiles: { id: string; name: string; active: boolean }[];
  selectedId: string | null;
  states: Record<string, FetchStateView>;
}) {
  const selectId = useId();
  const [profileId, setProfileId] = useState(selectedId ?? profiles[0]?.id ?? "");
  const state = states[profileId];

  if (profiles.length === 0) {
    return <p className="text-sm text-muted">Create a search profile to fetch Upwork jobs.</p>;
  }

  return (
    <div className="flex flex-wrap items-start gap-2">
      <div className="flex min-w-56 flex-col gap-1.5">
        <Label htmlFor={selectId}>Search profile</Label>
        <Select id={selectId} value={profileId} onChange={(event) => setProfileId(event.target.value)}>
          {profiles.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.active ? " (active)" : ""}
            </option>
          ))}
        </Select>
      </div>
      {state && (
        <div className="pt-6">
          {/* Keyed by profile so each profile's request is followed separately. */}
          <FetchJobsButton key={profileId} profileId={profileId} initial={state} size="md" />
        </div>
      )}
    </div>
  );
}
