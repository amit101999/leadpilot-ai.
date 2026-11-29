import { userRoute } from "@/lib/http/api";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rate-limit";
import { uuidParam } from "@/lib/validation/common";
import { exportRunWorkbook } from "@/modules/company-search/export-xlsx";

/** Excel download of one run's companies (?irrelevant=1 adds a "Not relevant" sheet). Recorded per download. */
export const GET = userRoute("OPERATOR", async ({ req, db, actor, params }) => {
  await enforceRateLimit(db, RATE_LIMITS.export, `user:${actor.id}`);
  const includeIrrelevant = req.nextUrl.searchParams.get("irrelevant") === "1";
  // ?emails=all also exports unverified emails (default: verified and likely only).
  const allEmailStatuses = req.nextUrl.searchParams.get("emails") === "all";
  const { buffer, rows, filename } = await exportRunWorkbook(db, actor, uuidParam.parse(params.id), {
    includeIrrelevant,
    allEmailStatuses,
  });
  return new Response(new Uint8Array(buffer), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "no-store",
      "x-export-rows": String(rows),
    },
  });
});
