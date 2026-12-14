import { getAdminCanvasDetail } from "#server/db/admin-content";
import { defineApiHandler, resourceId } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { fail, json } from "#server/utils/http";

export default defineApiHandler(async (event) => {
  const adminUser = await requireAdministrator(event);
  const canvas = await getAdminCanvasDetail(
    resourceId(event),
    event,
    adminUser,
  );

  if (!canvas) return fail(404, "NOT_FOUND", "画布不存在");

  return json({ canvas });
});
