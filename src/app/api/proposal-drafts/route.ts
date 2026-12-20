import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJson, userRoute } from "@/lib/http/api";
import { createDraft } from "@/modules/proposals/drafts";
import { getProviders } from "@/modules/providers";

/**
 * Body: { kind, jobId? , sourceTitle?, sourceText? }. Creates the draft and writes version 1. Returns
 * { draftId, error }: the draft exists even when writing failed (error is then the reason, and the draft page
 * offers "Try again").
 */
export const POST = userRoute("OPERATOR", async ({ req, db, actor, requestId }) => {
  const body = await parseJson(req, z.unknown());
  const result = await createDraft(db, getProviders().proposalAi, actor, body, requestId);
  return NextResponse.json({ data: result }, { status: 201 });
});
