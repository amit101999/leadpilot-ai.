import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJson, userRoute } from "@/lib/http/api";
import { createSearch, listSearches } from "@/modules/company-search/service";

/** Company searches of the signed-in operator (admins: all). */
export const GET = userRoute("OPERATOR", async ({ db, actor }) => listSearches(db, actor));

/** Body: { name, description?, criteria, defaultMaxResults?, defaultMaxCredits? } (validated by the service). */
export const POST = userRoute("OPERATOR", async ({ req, db, actor, requestId }) => {
  const body = await parseJson(req, z.unknown());
  return NextResponse.json({ data: await createSearch(db, actor, body, requestId) }, { status: 201 });
});
