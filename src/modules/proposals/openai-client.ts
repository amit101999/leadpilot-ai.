import OpenAI from "openai";
import { AiProviderError, type AiUsage } from "@/modules/ai/evaluator";
import { EMBEDDING_DIMENSIONS } from "@/lib/database/schema";

/** Proposal Studio's view of the model: embed text, and write one JSON answer against a strict schema. */
export interface ProposalAi {
  readonly id: string;
  readonly draftModel: string;
  readonly embeddingModel: string;
  checkConfiguration(): { configured: boolean; message: string };
  /** One vector per input, in order. Throws AiProviderError. */
  embed(texts: string[]): Promise<{ vectors: number[][]; usage: AiUsage | null }>;
  /** Raw JSON text from the model (validated by the caller). Throws AiProviderError. */
  write(request: WriteRequest): Promise<{ output: string; usage: AiUsage | null }>;
}

export interface WriteRequest {
  instructions: string;
  input: string;
  schemaName: string;
  schema: Record<string, unknown>;
}

/**
 * OpenAI Embeddings + Responses API. SDK retries are off; the drafts service decides what to retry so every
 * attempt is counted in the usage ledger. Inputs are never stored by OpenAI (`store: false`).
 */
export class OpenAiProposalAi implements ProposalAi {
  readonly id = "openai";
  readonly draftModel: string;
  private client: OpenAI | null = null;

  constructor(
    private readonly apiKey: string | undefined,
    draftModel: string | undefined,
    readonly embeddingModel: string,
    private readonly timeoutMs: number,
  ) {
    this.draftModel = draftModel ?? "";
  }

  checkConfiguration() {
    if (!this.apiKey) return { configured: false, message: "OPENAI_API_KEY is not set" };
    if (!this.draftModel)
      return { configured: false, message: "OPENAI_DRAFT_MODEL / OPENAI_MODEL is not set" };
    return { configured: true, message: `Drafts: ${this.draftModel}; embeddings: ${this.embeddingModel}` };
  }

  private getClient(): OpenAI {
    if (!this.checkConfiguration().configured) {
      throw new AiProviderError("OpenAI is not configured", "NOT_CONFIGURED");
    }
    this.client ??= new OpenAI({ apiKey: this.apiKey, maxRetries: 0 });
    return this.client;
  }

  async embed(texts: string[]) {
    const client = this.getClient();
    try {
      const response = await client.embeddings.create(
        {
          model: this.embeddingModel,
          input: texts,
          dimensions: EMBEDDING_DIMENSIONS,
          encoding_format: "float",
        },
        { timeout: this.timeoutMs },
      );
      const vectors = [...response.data].sort((a, b) => a.index - b.index).map((d) => d.embedding);
      if (vectors.length !== texts.length || vectors.some((v) => v.length !== EMBEDDING_DIMENSIONS)) {
        throw new AiProviderError("OpenAI returned embeddings of an unexpected shape", "PROVIDER");
      }
      return {
        vectors,
        usage: {
          model: response.model,
          inputTokens: response.usage.prompt_tokens,
          cachedInputTokens: 0,
          outputTokens: 0,
          reasoningTokens: 0,
        },
      };
    } catch (error) {
      throw toProviderError(error);
    }
  }

  async write(request: WriteRequest) {
    const client = this.getClient();
    try {
      const response = await client.responses.create(
        {
          model: this.draftModel,
          instructions: request.instructions,
          input: request.input,
          text: {
            format: { type: "json_schema", name: request.schemaName, schema: request.schema, strict: true },
          },
          store: false,
        },
        { timeout: this.timeoutMs },
      );
      const u = response.usage;
      return {
        output: response.output_text,
        usage: u
          ? {
              model: response.model,
              inputTokens: u.input_tokens,
              cachedInputTokens: u.input_tokens_details.cached_tokens,
              outputTokens: u.output_tokens,
              reasoningTokens: u.output_tokens_details.reasoning_tokens,
            }
          : null,
      };
    } catch (error) {
      throw toProviderError(error);
    }
  }
}

function toProviderError(error: unknown): AiProviderError {
  if (error instanceof AiProviderError) return error;
  if (error instanceof OpenAI.APIConnectionTimeoutError) {
    return new AiProviderError("OpenAI request timed out", "TIMEOUT");
  }
  if (error instanceof OpenAI.RateLimitError)
    return new AiProviderError("OpenAI rate limit", "RATE_LIMIT", 429);
  if (error instanceof OpenAI.APIError && [400, 401, 403, 404, 422].includes(error.status ?? 0)) {
    return new AiProviderError(
      `OpenAI refused the request (status ${error.status})`,
      "REJECTED",
      error.status,
    );
  }
  if (error instanceof OpenAI.APIError) {
    return new AiProviderError(
      `OpenAI API error (status ${error.status ?? "n/a"})`,
      "PROVIDER",
      error.status ?? null,
    );
  }
  return new AiProviderError("OpenAI request failed", "PROVIDER");
}
