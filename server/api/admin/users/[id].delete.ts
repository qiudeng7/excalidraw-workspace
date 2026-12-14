import { deleteAdminUser } from "#server/db/admin-access";
import { defineApiHandler, resourceId } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { body, fail, json } from "#server/utils/http";
import { apiRequest } from "#server/utils/request";

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);
  const data = await body(apiRequest(event));

  if (data.confirm !== true)
    return fail(400, "CONFIRM_REQUIRED", "请确认彻底删除该账户");
  const deleted = await deleteAdminUser(
    resourceId(event),
    event.context.cloudflare?.env?.CANVAS_ROOMS,
  );

  if (!deleted) return fail(404, "NOT_FOUND", "账户不存在");

  return json({ deleted: true });
});
