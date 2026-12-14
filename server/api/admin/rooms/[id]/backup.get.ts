import { adminBackupRoom } from "#server/db/admin-collaboration";
import { defineApiHandler, resourceId } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";

export default defineApiHandler(async (event) => {
  const adminUser = await requireAdministrator(event);

  return adminBackupRoom(resourceId(event), event, adminUser);
});
