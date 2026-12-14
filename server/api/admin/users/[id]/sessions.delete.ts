import { revokeAdminUserSessions } from "#server/db/admin-access";
import { defineApiHandler, resourceId } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { json } from "#server/utils/http";

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);
  const revoked = await revokeAdminUserSessions(resourceId(event));

  return json({ revoked });
});
