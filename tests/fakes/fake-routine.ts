import type { FireOutcome, RoutineTrigger } from "@/modules/fetch-requests/routine-trigger";

/** Records every start call instead of calling Claude. `next` sets the outcome of the following calls. */
export class FakeRoutineTrigger implements RoutineTrigger {
  configured = true;
  readonly fired: string[] = [];
  next: FireOutcome = { ok: true, sessionUrl: "https://claude.ai/code/session_test" };

  async fire(text: string): Promise<FireOutcome> {
    this.fired.push(text);
    return this.next;
  }

  reset(): void {
    this.configured = true;
    this.fired.length = 0;
    this.next = { ok: true, sessionUrl: "https://claude.ai/code/session_test" };
  }
}
