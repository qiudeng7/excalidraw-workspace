import { getQuery, type H3Event } from "h3";
import { fail } from "#server/utils/http";

export interface PageParams {
  page: number;
  pageSize: number;
  offset: number;
  search: string;
}

export function parsePageParams(
  event: H3Event,
  defaultPageSize = 20,
): PageParams {
  const query = getQuery(event);
  const rawPage = query.page;
  const rawPageSize = query.pageSize;
  const rawSearch = query.q;
  const page = rawPage === undefined ? 1 : Number(rawPage);
  const pageSize =
    rawPageSize === undefined ? defaultPageSize : Number(rawPageSize);

  if (!Number.isSafeInteger(page) || page < 1)
    return fail(400, "INVALID_PAGE", "页码无效");
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100)
    return fail(400, "INVALID_PAGE_SIZE", "每页条数需在 1–100 之间");
  const search = typeof rawSearch === "string" ? rawSearch.trim() : "";

  return {
    page,
    pageSize,
    offset: (page - 1) * pageSize,
    search,
  };
}

export function queryString(event: H3Event, key: string): string {
  const value = getQuery(event)[key];

  return typeof value === "string" ? value.trim() : "";
}

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}
