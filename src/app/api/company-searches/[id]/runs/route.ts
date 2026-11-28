import { NextResponse } from "next/server";
import { parseJson, userRoute } from "@/lib/http/api";
import { AppError } from "@/lib/http/errors";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { idempotencyKeySchema, uuidParam } from "@/lib/validation/common";
import { listRuns, startRun, startRunSchema, toRunView } from "@/modules/company-search/service";

export const GET = userRoute("OPERATOR", async ({ db, actor, params }) =>
  listRuns(db, actor, uuidParam.parse(params.id)),
);

/**
 * Starts a run (body: optional maxResults and maxCredits; defaults come from the search). The Idempotency-Key
 * header makes a double click safe: the same key returns the original run (200) instead of a new one (201).
 */
export const POST = userRoute("OPERATOR", async ({ req, db, actor, params, requestId }) => {
  const header = req.headers.get("idempotency-key");
  if (!header) throw new AppError("IDEMPOTENCY_KEY_REQUIRED", "Idempotency-Key header is required");
  const idempotencyKey = idempotencyKeySchema.parse(header);
  await enforceRateLimit(db, RATE_LIMITS.runCreate, `company-user:${actor.id}`);
  const limits = await parseJson(req, startRunSchema);
  const { run, created } = await startRun(
    db,
    actor,
    uuidParam.parse(params.id),
    { idempotencyKey, ...limits },
    requestId,
  );
  return NextResponse.json({ data: toRunView(run) }, { status: created ? 201 : 200 });
});
