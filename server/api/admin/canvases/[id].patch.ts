import { adminRenameCanvas } from "#server/db/admin-content";
import { defineApiHandler, resourceId } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { body, fail, json, name } from "#server/utils/http";
import { apiRequest } from "#server/utils/request";

export default defineApiHandler(async (event) => {
  const adminUser = await requireAdministrator(event);
  const data = await body(apiRequest(event));
  const canvas = await adminRenameCanvas(
    resourceId(event),
    name(data.name),
    event,
    adminUser,
  );

  if (!canvas) return fail(404, "NOT_FOUND", "画布不存在");

  return json({ canvas });
});
