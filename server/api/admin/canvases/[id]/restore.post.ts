import { adminRestoreCanvas } from "#server/db/admin-content";
import { defineApiHandler, resourceId } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { fail, json } from "#server/utils/http";

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);
  const canvas = await adminRestoreCanvas(
    resourceId(event),
    event.context.cloudflare?.env?.CANVAS_ROOMS,
  );

  if (!canvas) return fail(404, "NOT_FOUND", "画布不存在或当前状态不可恢复");

  return json({ canvas });
});
