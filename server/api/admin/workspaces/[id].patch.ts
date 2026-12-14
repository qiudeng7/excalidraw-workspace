import { adminRenameWorkspace } from "#server/db/admin-content";
import { defineApiHandler, resourceId } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { body, fail, json, name } from "#server/utils/http";
import { apiRequest } from "#server/utils/request";

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);
  const data = await body(apiRequest(event));
  const workspace = await adminRenameWorkspace(
    resourceId(event),
    name(data.name),
  );

  if (!workspace) return fail(404, "NOT_FOUND", "工作空间不存在");

  return json({ workspace });
});
