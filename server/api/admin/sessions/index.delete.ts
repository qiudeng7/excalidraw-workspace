import { deleteAdminSessions } from "#server/db/admin-access";
import { defineApiHandler } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { body, fail, json } from "#server/utils/http";
import { apiRequest } from "#server/utils/request";

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);
  const data = await body(apiRequest(event));
  const options: { tokenHashes?: string[]; expiredOnly?: boolean } = {};

  if (data.tokenHashes !== undefined) {
    if (
      !Array.isArray(data.tokenHashes) ||
      data.tokenHashes.some((value) => typeof value !== "string" || !value)
    )
      return fail(400, "INVALID_TOKEN_HASHES", "会话标识列表无效");
    options.tokenHashes = data.tokenHashes as string[];
  }

  if (data.expiredOnly !== undefined) {
    if (typeof data.expiredOnly !== "boolean")
      return fail(400, "INVALID_OPTIONS", "清理选项无效");
    options.expiredOnly = data.expiredOnly;
  }

  if (!options.tokenHashes?.length && !options.expiredOnly)
    return fail(400, "INVALID_OPTIONS", "请选择要删除的会话");
  const deleted = await deleteAdminSessions(options);

  return json({ deleted });
});
