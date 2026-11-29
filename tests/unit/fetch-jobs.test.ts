import { describe, expect, it } from "vitest";
import { ClaudeRoutineTrigger, safeSessionUrl } from "@/modules/fetch-requests/routine-trigger";
import { fetchWindow } from "@/modules/imports/schedule";

const HOUR = 3_600_000;
const now = new Date("2026-11-29T12:00:00Z");

describe("fetchWindow", () => {
  it("scans from the last successful sync minus the 30-minute overlap", () => {
    const window = fetchWindow(new Date(now.getTime() - 5 * HOUR), now);
    expect(window.from.toISOString()).toBe("2026-11-29T06:30:00.000Z");
    expect(window.to).toEqual(now);
  });

  it("scans the last 24 hours for a profile that never synced", () => {
    expect(fetchWindow(null, now).from.toISOString()).toBe("2026-11-28T12:00:00.000Z");
  });

  it("never scans more than 3 days back", () => {
    const window = fetchWindow(new Date(now.getTime() - 10 * 24 * HOUR), now);
    expect(window.from.toISOString()).toBe("2026-11-26T12:00:00.000Z");
  });

  it("never starts in the future", () => {
    expect(fetchWindow(new Date(now.getTime() + HOUR), now).from).toEqual(now);
  });
});

const FIRE_URL = "https://api.anthropic.com/v1/claude_code/routines/trig_x/fire";

function trigger(respond: (init: RequestInit) => Response | Promise<Response>, configured = true) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fake = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return respond(init);
  }) as unknown as typeof fetch;
  const t = new ClaudeRoutineTrigger(
    { fireUrl: configured ? FIRE_URL : undefined, token: "secret-token", timeoutMs: 1000 },
    fake,
  );
  return { t, calls };
}

describe("ClaudeRoutineTrigger", () => {
  it("posts the text with the token and beta header, and keeps a claude.ai session link", async () => {
    const { t, calls } = trigger(() =>
      Response.json({ claude_code_session_id: "s1", claude_code_session_url: "https://claude.ai/code/s1" }),
    );
    expect(await t.fire("profile=abc")).toEqual({ ok: true, sessionUrl: "https://claude.ai/code/s1" });
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(calls[0]!.url).toBe(FIRE_URL);
    expect(headers.authorization).toBe("Bearer secret-token");
    expect(headers["anthropic-beta"]).toBe("experimental-cc-routine-2026-04-01");
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({ text: "profile=abc" });
  });

  it("calls nothing when not configured", async () => {
    const { t, calls } = trigger(() => Response.json({}), false);
    expect(t.configured).toBe(false);
    expect((await t.fire("x")).ok).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it.each([
    [401, "Claude rejected the routine token (regenerate it on claude.ai)"],
    [404, "Claude does not know this routine (check the fire URL)"],
    [429, "Claude's routine run limit is reached for now"],
    [500, "Claude answered HTTP 500"],
  ])("explains HTTP %i without the token", async (status, error) => {
    const { t } = trigger(() => new Response("secret-token echoed", { status }));
    const outcome = await t.fire("x");
    expect(outcome).toEqual({ ok: false, error });
    expect(JSON.stringify(outcome)).not.toContain("secret-token");
  });

  it("reports a network failure", async () => {
    const { t } = trigger(() => {
      throw new TypeError("fetch failed");
    });
    expect(await t.fire("x")).toEqual({ ok: false, error: "Claude could not be reached" });
  });
});

describe("safeSessionUrl", () => {
  it.each([
    ["https://claude.ai/code/session_1", "https://claude.ai/code/session_1"],
    ["https://www.claude.ai/x", "https://www.claude.ai/x"],
    ["http://claude.ai/x", null],
    ["https://evil.example/claude.ai", null],
    ["javascript:alert(1)", null],
    [42, null],
  ])("%s → %s", (input, expected) => {
    expect(safeSessionUrl(input)).toBe(expected);
  });
});
