"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { EmptyState } from "@/components/ui/panel";
import { ApiError, apiFetch } from "@/lib/http/client";

interface Entry {
  id: string;
  kind: "EMAIL" | "DOMAIN";
  value: string;
  reason: string | null;
  createdAt: string;
}

/** Add and remove do-not-contact entries (an e-mail address or a whole domain). */
export function SuppressionsManager({ entries }: { entries: Entry[] }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function add(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await apiFetch("/api/contact-suppressions", {
        method: "POST",
        body: { value, reason: reason || null },
      });
      toast.success(`${value} added`);
      setValue("");
      setReason("");
      router.refresh();
    } catch (err) {
      const message =
        err instanceof ApiError ? (err.fieldErrors().value ?? err.message) : "Could not be added.";
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(entry: Entry) {
    setBusy(true);
    try {
      await apiFetch(`/api/contact-suppressions/${entry.id}`, { method: "DELETE" });
      toast.success(`${entry.value} removed`);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not be removed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        onSubmit={add}
        className="grid gap-3 px-4 py-4 md:grid-cols-[2fr_2fr_auto] md:items-end"
        noValidate
      >
        <Field id="suppression-value" label="E-mail address or domain" error={error}>
          <Input
            id="suppression-value"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="name@example.com or example.com"
            aria-invalid={error ? true : undefined}
          />
        </Field>
        <Field id="suppression-reason" label="Reason (optional)">
          <Input
            id="suppression-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Asked not to be contacted"
            maxLength={300}
          />
        </Field>
        <Button type="submit" disabled={busy || value.trim().length < 3}>
          Add
        </Button>
      </form>

      {entries.length === 0 ? (
        <EmptyState title="Nobody on the list yet" />
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <caption className="sr-only">Do-not-contact list</caption>
            <thead className="text-muted">
              <tr className="border-b border-line">
                <th scope="col" className="px-4 py-2 font-medium">
                  E-mail or domain
                </th>
                <th scope="col" className="px-4 py-2 font-medium">
                  Type
                </th>
                <th scope="col" className="px-4 py-2 font-medium">
                  Reason
                </th>
                <th scope="col" className="px-4 py-2 font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-2 font-medium">{e.value}</td>
                  <td className="px-4 py-2 text-muted">{e.kind === "EMAIL" ? "E-mail" : "Whole domain"}</td>
                  <td className="px-4 py-2 text-muted">{e.reason ?? "–"}</td>
                  <td className="px-4 py-2 text-right">
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => remove(e)}>
                      Remove
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
