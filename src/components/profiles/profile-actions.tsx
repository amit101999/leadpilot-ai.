"use client";

import { Power } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/http/client";

/** "Make active" for an inactive profile (audited on the server). Nothing to show for the active one. */
export function ProfileActions({
  profile,
  size = "sm",
}: {
  profile: { id: string; name: string; active: boolean; archived: boolean };
  size?: "sm" | "md";
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (profile.archived || profile.active) return null;

  async function activate() {
    setBusy(true);
    try {
      await apiFetch(`/api/profiles/${profile.id}/activate`, { method: "POST" });
      toast.success(`"${profile.name}" is now the active profile. The Upwork sync fetches jobs only for it.`);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "The profile could not be made active.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button variant="secondary" size={size} disabled={busy} onClick={activate}>
      <Power />
      Make active
    </Button>
  );
}
