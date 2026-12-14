import { deleteAdminRateLimits } from "#server/db/admin-access";
import { defineApiHandler } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { body, fail, json } from "#server/utils/http";
import { apiRequest } from "#server/utils/request";

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);
  const data = await body(apiRequest(event));
  const options: { key?: string; expiredOnly?: boolean; all?: boolean } = {};

  if (data.key !== undefined) {
    if (typeof data.key !== "string" || !data.key)
      return fail(400, "INVALID_KEY", "限流键无效");
    options.key = data.key;
  }

  if (data.expiredOnly !== undefined) {
    if (typeof data.expiredOnly !== "boolean")
      return fail(400, "INVALID_OPTIONS", "清理选项无效");
    options.expiredOnly = data.expiredOnly;
  }

  if (data.all !== undefined) {
    if (typeof data.all !== "boolean")
      return fail(400, "INVALID_OPTIONS", "清理选项无效");
    options.all = data.all;
  }

  if (!options.key && !options.expiredOnly && !options.all)
    return fail(400, "INVALID_OPTIONS", "请选择要删除的限流记录");
  const deleted = await deleteAdminRateLimits(options);

  return json({ deleted });
});
