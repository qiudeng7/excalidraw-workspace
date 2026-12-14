import { adminRestoreWorkspace } from "#server/db/admin-content";
import { defineApiHandler, resourceId } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { fail, json } from "#server/utils/http";

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);
  const workspace = await adminRestoreWorkspace(
    resourceId(event),
    event.context.cloudflare?.env?.CANVAS_ROOMS,
  );

  if (!workspace)
    return fail(404, "NOT_FOUND", "工作空间不存在或当前状态不可恢复");

  return json({ workspace });
});
