import { listAdminCanvasSessions } from "#server/db/admin-collaboration";
import { parsePageParams, queryString } from "#server/utils/admin-query";
import { defineApiHandler } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { json } from "#server/utils/http";

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);
  const params = parsePageParams(event);

  return json(
    await listAdminCanvasSessions({
      ...params,
      canvasId: queryString(event, "canvasId") || undefined,
      status: queryString(event, "status") || undefined,
    }),
  );
});
