import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJson, userRoute } from "@/lib/http/api";
import { createProject } from "@/modules/proposals/projects";
import { getProviders } from "@/modules/providers";

/** Body: project fields (validated by the service). Embeds the project; `indexError` reports a failed embedding. */
export const POST = userRoute("OPERATOR", async ({ req, db, actor, requestId }) => {
  const body = await parseJson(req, z.unknown());
  const result = await createProject(db, getProviders().proposalAi, actor, body, requestId);
  return NextResponse.json({ data: result }, { status: 201 });
});
