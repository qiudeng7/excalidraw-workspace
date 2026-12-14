import {
  batchAdminRecycleBin,
  type AdminRecycleBinKind,
} from "#server/db/admin-collaboration";
import { defineApiHandler } from "#server/utils/api";
import { requireAdministrator } from "#server/utils/auth";
import { body, fail, json } from "#server/utils/http";
import { apiRequest } from "#server/utils/request";

function isRecycleKind(value: unknown): value is AdminRecycleBinKind {
  return value === "workspace" || value === "folder" || value === "canvas";
}

export default defineApiHandler(async (event) => {
  await requireAdministrator(event);
  const data = await body(apiRequest(event));

  if (data.action !== "restore" && data.action !== "purge")
    return fail(400, "INVALID_ACTION", "批量操作类型无效");
  if (!Array.isArray(data.items))
    return fail(400, "INVALID_ITEMS", "回收项目列表无效");
  const items: { kind: AdminRecycleBinKind; id: string }[] = [];

  for (const item of data.items) {
    if (
      !item ||
      typeof item !== "object" ||
      !("kind" in item) ||
      !isRecycleKind(item.kind) ||
      !("id" in item) ||
      typeof item.id !== "string" ||
      !item.id
    )
      return fail(400, "INVALID_ITEMS", "回收项目列表无效");
    items.push({ kind: item.kind, id: item.id });
  }

  return json(
    await batchAdminRecycleBin(
      data.action,
      items,
      event.context.cloudflare?.env?.CANVAS_ROOMS,
    ),
  );
});
