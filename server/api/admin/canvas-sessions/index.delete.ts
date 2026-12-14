import { deleteAdminCanvasSessions } from "#server/db/admin-collaboration";
import { defineApiHandler } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { body, fail, json } from "#server/utils/http";
import { apiRequest } from "#server/utils/request";

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);
  const data = await body(apiRequest(event));
  const options: {
    canvasId?: string;
    clientId?: string;
    expiredOnly?: boolean;
  } = {};

  if (data.canvasId !== undefined) {
    if (typeof data.canvasId !== "string" || !data.canvasId)
      return fail(400, "INVALID_CANVAS", "画布标识无效");
    options.canvasId = data.canvasId;
  }

  if (data.clientId !== undefined) {
    if (typeof data.clientId !== "string" || !data.clientId)
      return fail(400, "INVALID_CLIENT", "打开会话标识无效");
    options.clientId = data.clientId;
  }

  if (data.expiredOnly !== undefined) {
    if (typeof data.expiredOnly !== "boolean")
      return fail(400, "INVALID_EXPIRED_ONLY", "过期筛选需为布尔值");
    options.expiredOnly = data.expiredOnly;
  }

  return json({
    deleted: await deleteAdminCanvasSessions(options),
  });
});
