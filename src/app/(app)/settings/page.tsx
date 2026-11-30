import type { Metadata } from "next";
import { ChangePasswordForm } from "@/components/settings/change-password-form";
import { ImportTokensManager } from "@/components/settings/import-tokens-manager";
import { RecipientsManager } from "@/components/settings/recipients-manager";
import { SyncSchedulerForm } from "@/components/settings/sync-scheduler";
import { ThemeChoice } from "@/components/settings/theme-choice";
import { Panel } from "@/components/ui/panel";
import { hasRole } from "@/lib/auth/authorization";
import { requireUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/database/client";
import { listImportTokens } from "@/modules/imports/tokens";
import { listRecipients } from "@/modules/notifications/recipients";
import { getSchedule } from "@/modules/scheduler/service";

export const metadata: Metadata = { title: "Settings" };

const ROLE_TEXT: Record<string, string> = {
  ADMIN: "Admin: everything, including the audit log",
  OPERATOR: "Operator: run the agent and change profiles and recipients",
  VIEWER: "Viewer: read-only",
};

export default async function SettingsPage() {
  const { user, actor } = await requireUser();
  const recipients = await listRecipients(getDb(), actor, true);
  const schedule = await getSchedule(getDb(), actor.id);
  const tokens = hasRole(actor, "OPERATOR") ? await listImportTokens(getDb(), actor) : [];

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.01em]">Settings</h1>
      </header>

      <Panel id="account" title="Account">
        <dl className="grid gap-x-8 gap-y-2.5 px-4 py-4 text-sm sm:grid-cols-[160px_1fr]">
          <dt className="text-muted">Email</dt>
          <dd>{user.email}</dd>
          {user.name && (
            <>
              <dt className="text-muted">Name</dt>
              <dd>{user.name}</dd>
            </>
          )}
          <dt className="text-muted">Role</dt>
          <dd>{ROLE_TEXT[user.role] ?? user.role}</dd>
        </dl>
      </Panel>

      <Panel
        id="sync-scheduler"
        title="Sync scheduler"
        description="How often LeadPilot fetches new Upwork jobs for your active profile. It stays as set until you change it, whichever profile is active."
      >
        <SyncSchedulerForm schedule={schedule} canEdit={hasRole(actor, "OPERATOR")} />
      </Panel>

      <Panel id="password" title="Change password">
        <ChangePasswordForm />
      </Panel>

      <Panel
        id="recipients"
        title="Alert recipients"
        description="E-mail addresses that receive lead alerts. Choose them for each profile on the Search Profiles page."
      >
        <RecipientsManager recipients={recipients} canEdit={hasRole(actor, "OPERATOR")} />
      </Panel>

      {hasRole(actor, "OPERATOR") && (
        <Panel
          id="import-tokens"
          title="Import tokens"
          description="The Upwork sync agent uses a token to send jobs to LeadPilot as you. See docs/upwork-sync.md."
        >
          <ImportTokensManager tokens={tokens} canEdit />
        </Panel>
      )}

      <Panel id="appearance" title="Appearance">
        <ThemeChoice />
      </Panel>
    </div>
  );
}
