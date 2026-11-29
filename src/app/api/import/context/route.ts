import { z } from "zod";
import { parseQuery, tokenRoute } from "@/lib/http/api";
import { q } from "@/lib/validation/common";
import { getImportContext } from "@/modules/imports/service";

const query = z.object({ scheduled: q.bool(), profileId: q.uuid() });

/**
 * GET /api/import/context?scheduled=true|false[&profileId=<uuid>] — profiles to sync, their keywords, filters
 * and due state. `profileId` comes from a "Fetch jobs" click: only that profile, if its request is open.
 */
export const GET = tokenRoute("OPERATOR", async ({ req, db, actor }) => {
  const { scheduled, profileId } = parseQuery(req, query);
  return getImportContext(db, actor, { scheduled: scheduled ?? false, profileId });
});
