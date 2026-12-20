import { userRoute } from "@/lib/http/api";
import { uuidParam } from "@/lib/validation/common";
import { retryDraft } from "@/modules/proposals/drafts";
import { getProviders } from "@/modules/providers";

/** Writes version 1 again for a draft whose first generation failed. */
export const POST = userRoute("OPERATOR", async ({ db, actor, params, requestId }) =>
  retryDraft(db, getProviders().proposalAi, actor, uuidParam.parse(params.id), requestId),
);
