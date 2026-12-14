import { getAdminWorkspaceDetail } from "#server/db/admin-content";
import { defineApiHandler, resourceId } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { fail, json } from "#server/utils/http";

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);
  const workspace = await getAdminWorkspaceDetail(resourceId(event));

  if (!workspace) return fail(404, "NOT_FOUND", "工作空间不存在");

  return json({ workspace });
});
