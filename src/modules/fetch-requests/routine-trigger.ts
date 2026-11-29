/**
 * Starts the Claude cloud routine (a Claude Code "scheduled task") that runs the Upwork sync, through the
 * routine's API trigger. The token can only start that one routine; it is sent only to api.anthropic.com
 * (enforced by the env schema) and never logged or returned.
 *
 * API (research preview, may change): POST <fire URL> with a Bearer token and a beta header; the body's
 * `text` reaches the run as an untrusted payload block, which the sync skill reads.
 */

export type FireOutcome = { ok: true; sessionUrl: string | null } | { ok: false; error: string };

export interface RoutineTrigger {
  /** False when the fire URL or token is missing: nothing is called. */
  readonly configured: boolean;
  fire(text: string): Promise<FireOutcome>;
}

export interface RoutineTriggerConfig {
  fireUrl?: string;
  token?: string;
  timeoutMs: number;
}

const BETA_HEADER = "experimental-cc-routine-2026-04-01";

export class ClaudeRoutineTrigger implements RoutineTrigger {
  constructor(
    private readonly config: RoutineTriggerConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  get configured(): boolean {
    return Boolean(this.config.fireUrl && this.config.token);
  }

  async fire(text: string): Promise<FireOutcome> {
    if (!this.configured) return { ok: false, error: "The Claude routine is not configured" };
    let response: Response;
    try {
      response = await this.fetchImpl(this.config.fireUrl!, {
        method: "POST",
        headers: {
          authorization: `Bearer ${this.config.token}`,
          "anthropic-beta": BETA_HEADER,
          "anthropic-version": "2023-06-01",
          "content-type": "application/json",
        },
        body: JSON.stringify({ text }),
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
    } catch (error) {
      const timedOut = error instanceof Error && error.name === "TimeoutError";
      return {
        ok: false,
        error: timedOut ? "The Claude routine did not answer in time" : "Claude could not be reached",
      };
    }
    if (response.status === 401 || response.status === 403) {
      return { ok: false, error: "Claude rejected the routine token (regenerate it on claude.ai)" };
    }
    if (response.status === 404)
      return { ok: false, error: "Claude does not know this routine (check the fire URL)" };
    if (response.status === 429) return { ok: false, error: "Claude's routine run limit is reached for now" };
    if (!response.ok) return { ok: false, error: `Claude answered HTTP ${response.status}` };
    const body = (await response.json().catch(() => null)) as { claude_code_session_url?: unknown } | null;
    return { ok: true, sessionUrl: safeSessionUrl(body?.claude_code_session_url) };
  }
}

/** Only an https link on claude.ai is kept: the page shows it as a link. */
export function safeSessionUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 500) return null;
  try {
    const url = new URL(value);
    const host = url.hostname;
    return url.protocol === "https:" && (host === "claude.ai" || host.endsWith(".claude.ai"))
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}
