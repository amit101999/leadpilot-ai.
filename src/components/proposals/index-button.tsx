"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/http/client";

/** Embeds every project that is not indexed or out of date. */
export function IndexButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    try {
      const result = await apiFetch<{ embedded: number; error: string | null }>("/api/past-projects/index", {
        method: "POST",
      });
      if (result.error) toast.error(`Indexing failed: ${result.error}`);
      else
        toast.success(
          result.embedded ? `${result.embedded} project(s) indexed` : "Everything is already indexed",
        );
      router.refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Indexing failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button variant="secondary" onClick={run} disabled={busy}>
      {busy ? "Indexing…" : "Index now"}
    </Button>
  );
}
