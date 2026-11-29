import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJson, userRoute } from "@/lib/http/api";
import { addSuppression, listSuppressions } from "@/modules/company-search/contacts";

/** The signed-in user's do-not-contact list (e-mail addresses and domains). */
export const GET = userRoute("OPERATOR", async ({ db, actor }) => listSuppressions(db, actor));

export const POST = userRoute("OPERATOR", async ({ req, db, actor }) => {
  const entry = await addSuppression(db, actor, await parseJson(req, z.unknown()));
  return NextResponse.json({ data: entry }, { status: 201 });
});
