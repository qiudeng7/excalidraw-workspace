import { listAdminSessions } from "#server/db/admin-access";
import { parsePageParams, queryString } from "#server/utils/admin-query";
import { defineApiHandler } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { json } from "#server/utils/http";

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);
  const params = parsePageParams(event);
  const sessions = await listAdminSessions({
    ...params,
    userId: queryString(event, "userId") || undefined,
    status: queryString(event, "status") || undefined,
  });

  return json(sessions);
});
