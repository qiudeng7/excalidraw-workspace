import { adminCopyCanvasToWorkspace } from "#server/db/admin-content";
import { defineApiHandler, resourceId } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { body, fail, json, name } from "#server/utils/http";
import { apiRequest } from "#server/utils/request";

export default defineApiHandler(async (event) => {
  const adminUser = await requireAdministrator(event);
  const data = await body(apiRequest(event));

  if (typeof data.workspaceId !== "string" || !data.workspaceId)
    return fail(400, "INVALID_WORKSPACE", "目标工作区无效");
  const customName = data.name === undefined ? undefined : name(data.name);
  const result = await adminCopyCanvasToWorkspace(
    resourceId(event),
    data.workspaceId,
    customName,
    event,
    adminUser,
  );

  return json(result);
});
