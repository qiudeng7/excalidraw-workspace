import { defineApiHandler } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { runAdminCleanup } from "#server/utils/cleanup";
import { json } from "#server/utils/http";

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);
  const report = await runAdminCleanup(
    event.context.cloudflare?.env?.CANVAS_ROOMS,
  );

  return json({ report });
});
