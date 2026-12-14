import { listAdminCanvases } from "#server/db/admin-content";
import { parsePageParams, queryString } from "#server/utils/admin-query";
import { defineApiHandler } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { json } from "#server/utils/http";

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);
  const params = parsePageParams(event);

  return json(
    await listAdminCanvases({
      ...params,
      workspaceId: queryString(event, "workspaceId") || undefined,
      userId: queryString(event, "userId") || undefined,
      syncMode: queryString(event, "syncMode") || undefined,
      status: queryString(event, "status") || undefined,
    }),
  );
});
