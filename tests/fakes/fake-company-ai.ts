import { AiProviderError } from "@/modules/ai/evaluator";
import type { CompanyAiChecker, CompanyFitInput } from "@/modules/company-search/ai-check";

/**
 * Deterministic stand-in for the AI company check. A company is a fit when its description contains the word
 * "certified"; `failNext` scripts provider errors. Reports usage so the ledger path is exercised.
 */
export class FakeCompanyAi implements CompanyAiChecker {
  readonly id = "mock";
  readonly model = "mock-company-fit-v1";
  readonly calls: CompanyFitInput[] = [];
  private failures = 0;

  failNext(times = 1): void {
    this.failures += times;
  }

  checkConfiguration() {
    return { configured: true, message: "Fake company AI (tests only)" };
  }

  async check(input: CompanyFitInput) {
    this.calls.push(input);
    if (this.failures > 0) {
      this.failures -= 1;
      throw new AiProviderError("Fake AI unavailable", "PROVIDER", 503);
    }
    const fit = /\bcertified\b/i.test(input.company.description ?? "");
    return {
      output: JSON.stringify({
        fit,
        score: fit ? 90 : 20,
        reason: fit ? "Certified partner for the requested platform." : "No sign of the requested service.",
      }),
      usage: {
        model: this.model,
        inputTokens: 300,
        cachedInputTokens: 0,
        outputTokens: 30,
        reasoningTokens: 0,
      },
    };
  }
}
