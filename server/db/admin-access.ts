import { db } from "@nuxthub/db";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  or,
  sql,
  type SQLWrapper,
} from "drizzle-orm";
import type {
  AdminCanvasSummary,
  AdminOverview,
  AdminPage,
  AdminRateLimitRecord,
  AdminResourceStatus,
  AdminSessionRecord,
  AdminUserDetail,
  AdminUserSummary,
  AdminWorkspaceSummary,
} from "#shared/admin";
import { projectNodeRoom } from "#server/collaboration/node-projection";
import {
  dispatchRoomCommand,
  type RoomNamespace,
} from "#server/collaboration/transport";
import { NO_PASSWORD } from "#server/db/accounts";
import * as tables from "#server/db/schema";
import type { PageParams } from "#server/utils/admin-query";
import { ApiError, fail } from "#server/utils/http";
import { deleteSnapshots } from "#server/utils/snapshots";

interface UserSummaryRow {
  id: string;
  email: string;
  name: string;
  role: "admin" | "user";
  provider: "local" | "oidc";
  issuer: string | null;
  subject: string | null;
  createdAt: string;
  workspaceCount: number;
  canvasCount: number;
  activeSessionCount: number;
}

interface WorkspaceRow {
  id: string;
  name: string;
  userId: string;
  ownerEmail: string;
  ownerName: string;
  catalogRevision: number;
  folderCount: number;
  canvasCount: number;
  deleting: number;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface CanvasRow {
  id: string;
  name: string;
  workspaceId: string;
  workspaceName: string;
  userId: string;
  ownerEmail: string;
  ownerName: string;
  parentId: string | null;
  revision: number;
  objectKey: string | null;
  syncMode: "legacy" | "preparing" | "collaborative";
  roomEpoch: string | null;
  pinned: boolean;
  purging: number;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface SessionRow {
  tokenHash: string;
  userId: string;
  userEmail: string;
  userName: string;
  userRole: "admin" | "user";
  expiresAt: number;
}

function contains(column: SQLWrapper, search: string) {
  return sql`instr(lower(${column}), lower(${search})) > 0`;
}

function emailAddress(value: unknown) {
  if (
    typeof value !== "string" ||
    value.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
  )
    return fail(400, "INVALID_EMAIL", "请输入有效邮箱");

  return value.trim().toLowerCase();
}

function accountName(value: unknown) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > 100)
    return fail(400, "INVALID_NAME", "名称需为 1–100 个字符");

  return value.trim();
}

function summaryColumns(now: number) {
  return {
    id: tables.users.id,
    email: tables.users.email,
    name: tables.users.name,
    role: tables.users.role,
    provider: tables.users.provider,
    issuer: tables.users.issuer,
    subject: tables.users.subject,
    createdAt: tables.users.createdAt,
    workspaceCount:
      sql<number>`(select count(*) from workspaces where workspaces.user_id = users.id)`.mapWith(
        Number,
      ),
    canvasCount:
      sql<number>`(select count(*) from canvases inner join workspaces on canvases.workspace_id = workspaces.id where workspaces.user_id = users.id)`.mapWith(
        Number,
      ),
    activeSessionCount:
      sql<number>`(select count(*) from sessions where sessions.user_id = users.id and sessions.expires_at > ${now})`.mapWith(
        Number,
      ),
  };
}

function summaryColumnsForWorkspace() {
  return {
    id: tables.workspaces.id,
    name: tables.workspaces.name,
    userId: tables.workspaces.userId,
    ownerEmail: tables.users.email,
    ownerName: tables.users.name,
    catalogRevision: tables.workspaces.catalogRevision,
    folderCount:
      sql<number>`(select count(*) from folders where folders.workspace_id = workspaces.id)`.mapWith(
        Number,
      ),
    canvasCount:
      sql<number>`(select count(*) from canvases where canvases.workspace_id = workspaces.id)`.mapWith(
        Number,
      ),
    deleting: tables.workspaces.deleting,
    deletedAt: tables.workspaces.deletedAt,
    createdAt: tables.workspaces.createdAt,
    updatedAt: tables.workspaces.updatedAt,
  };
}

function canvasColumns() {
  return {
    id: tables.canvases.id,
    name: tables.canvases.name,
    workspaceId: tables.canvases.workspaceId,
    workspaceName: tables.workspaces.name,
    userId: tables.workspaces.userId,
    ownerEmail: tables.users.email,
    ownerName: tables.users.name,
    parentId: tables.canvases.parentId,
    revision: tables.canvases.revision,
    objectKey: tables.canvases.objectKey,
    syncMode: tables.canvases.syncMode,
    roomEpoch: tables.canvases.roomEpoch,
    pinned: tables.canvases.pinned,
    purging: tables.canvases.purging,
    deletedAt: tables.canvases.deletedAt,
    createdAt: tables.canvases.createdAt,
    updatedAt: tables.canvases.updatedAt,
  };
}

function sessionColumns() {
  return {
    tokenHash: tables.sessions.tokenHash,
    userId: tables.sessions.userId,
    userEmail: tables.users.email,
    userName: tables.users.name,
    userRole: tables.users.role,
    expiresAt: tables.sessions.expiresAt,
  };
}

function userSummary(row: UserSummaryRow): AdminUserSummary {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    provider: row.provider,
    issuer: row.issuer,
    subject: row.subject,
    createdAt: row.createdAt,
    workspaceCount: Number(row.workspaceCount),
    canvasCount: Number(row.canvasCount),
    activeSessionCount: Number(row.activeSessionCount),
  };
}

function workspaceSummary(row: WorkspaceRow): AdminWorkspaceSummary {
  return {
    id: row.id,
    name: row.name,
    userId: row.userId,
    ownerEmail: row.ownerEmail,
    ownerName: row.ownerName,
    catalogRevision: row.catalogRevision,
    folderCount: Number(row.folderCount),
    canvasCount: Number(row.canvasCount),
    status: workspaceStatus(row.deleting, row.deletedAt),
    deleting: row.deleting !== 0,
    deletedAt: row.deletedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function canvasSummary(row: CanvasRow): AdminCanvasSummary {
  return {
    id: row.id,
    name: row.name,
    workspaceId: row.workspaceId,
    workspaceName: row.workspaceName,
    userId: row.userId,
    ownerEmail: row.ownerEmail,
    ownerName: row.ownerName,
    parentId: row.parentId,
    revision: row.revision,
    objectKey: row.objectKey,
    syncMode: row.syncMode,
    roomEpoch: row.roomEpoch,
    pinned: row.pinned,
    status: canvasStatus(row.purging, row.deletedAt),
    deletedAt: row.deletedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function sessionRecord(row: SessionRow, now: number): AdminSessionRecord {
  return {
    tokenHash: row.tokenHash,
    tokenPrefix: row.tokenHash.slice(0, 12),
    userId: row.userId,
    userEmail: row.userEmail,
    userName: row.userName,
    userRole: row.userRole,
    expiresAt: row.expiresAt,
    expired: row.expiresAt <= now,
  };
}

function workspaceStatus(
  deleting: number,
  deletedAt: string | null,
): AdminResourceStatus {
  if (deleting) return "purging";

  return deletedAt ? "recycled" : "active";
}

function canvasStatus(
  purging: number,
  deletedAt: string | null,
): AdminResourceStatus {
  if (purging) return "purging";

  return deletedAt ? "recycled" : "active";
}

export async function adminOverview(now = Date.now()): Promise<AdminOverview> {
  const activeWorkspaces = and(
    eq(tables.workspaces.deleting, 0),
    isNull(tables.workspaces.deletedAt),
  );
  const recycledWorkspaces = and(
    eq(tables.workspaces.deleting, 0),
    isNotNull(tables.workspaces.deletedAt),
  );
  const recycledFolderRoots = sql`NOT EXISTS (SELECT 1 FROM folders parent WHERE parent.id = ${tables.folders.parentId}
    AND parent.delete_batch_id = ${tables.folders.deleteBatchId})`;

  const [
    usersRow,
    activeSessionsRow,
    rateLimitsRow,
    providersRow,
    enabledProvidersRow,
    settingsRow,
    workspacesRow,
    recycledWorkspacesRow,
    foldersRow,
    recycledFoldersRow,
    canvasesRow,
    recycledCanvasesRow,
    collaborativeRoomsRow,
    librariesRow,
    activeCanvasSessionsRow,
  ] = await db.batch([
    db.select({ total: count() }).from(tables.users),
    db
      .select({ total: count() })
      .from(tables.sessions)
      .where(gt(tables.sessions.expiresAt, now)),
    db.select({ total: count() }).from(tables.rateLimits),
    db.select({ total: count() }).from(tables.oidcProviders),
    db
      .select({ total: count() })
      .from(tables.oidcProviders)
      .where(eq(tables.oidcProviders.enabled, true)),
    db
      .select({ registrationEnabled: tables.settings.registrationEnabled })
      .from(tables.settings)
      .where(eq(tables.settings.id, 1)),
    db
      .select({ total: count() })
      .from(tables.workspaces)
      .where(activeWorkspaces),
    db
      .select({ total: count() })
      .from(tables.workspaces)
      .where(recycledWorkspaces),
    db
      .select({ total: count() })
      .from(tables.folders)
      .innerJoin(
        tables.workspaces,
        eq(tables.folders.workspaceId, tables.workspaces.id),
      )
      .where(and(activeWorkspaces, isNull(tables.folders.deletedAt))),
    db
      .select({ total: count() })
      .from(tables.folders)
      .innerJoin(
        tables.workspaces,
        eq(tables.folders.workspaceId, tables.workspaces.id),
      )
      .where(
        and(
          activeWorkspaces,
          isNotNull(tables.folders.deletedAt),
          isNotNull(tables.folders.deleteBatchId),
          eq(tables.folders.purging, 0),
          recycledFolderRoots,
        ),
      ),
    db
      .select({ total: count() })
      .from(tables.canvases)
      .innerJoin(
        tables.workspaces,
        eq(tables.canvases.workspaceId, tables.workspaces.id),
      )
      .where(and(activeWorkspaces, isNull(tables.canvases.deletedAt))),
    db
      .select({ total: count() })
      .from(tables.canvases)
      .innerJoin(
        tables.workspaces,
        eq(tables.canvases.workspaceId, tables.workspaces.id),
      )
      .where(
        and(
          activeWorkspaces,
          isNotNull(tables.canvases.deletedAt),
          isNull(tables.canvases.deleteBatchId),
          eq(tables.canvases.purging, 0),
        ),
      ),
    db
      .select({ total: count() })
      .from(tables.canvases)
      .innerJoin(
        tables.workspaces,
        eq(tables.canvases.workspaceId, tables.workspaces.id),
      )
      .where(
        and(
          activeWorkspaces,
          isNull(tables.canvases.deletedAt),
          inArray(tables.canvases.syncMode, ["preparing", "collaborative"]),
        ),
      ),
    db.select({ total: count() }).from(tables.libraries),
    db
      .select({ total: count() })
      .from(tables.canvasSessions)
      .where(gt(tables.canvasSessions.expiresAt, now)),
  ]);
  const recycledWorkspaceTotal = recycledWorkspacesRow[0]?.total ?? 0;
  const recycledFolderTotal = recycledFoldersRow[0]?.total ?? 0;
  const recycledCanvasTotal = recycledCanvasesRow[0]?.total ?? 0;

  return {
    users: usersRow[0]?.total ?? 0,
    activeSessions: activeSessionsRow[0]?.total ?? 0,
    rateLimits: rateLimitsRow[0]?.total ?? 0,
    oidcProviders: providersRow[0]?.total ?? 0,
    enabledOidcProviders: enabledProvidersRow[0]?.total ?? 0,
    registrationEnabled: !!settingsRow[0]?.registrationEnabled,
    workspaces: workspacesRow[0]?.total ?? 0,
    recycledWorkspaces: recycledWorkspaceTotal,
    folders: foldersRow[0]?.total ?? 0,
    recycledFolders: recycledFolderTotal,
    canvases: canvasesRow[0]?.total ?? 0,
    recycledCanvases: recycledCanvasTotal,
    collaborativeRooms: collaborativeRoomsRow[0]?.total ?? 0,
    libraries: librariesRow[0]?.total ?? 0,
    activeCanvasSessions: activeCanvasSessionsRow[0]?.total ?? 0,
    recycleBinTotal:
      recycledWorkspaceTotal + recycledFolderTotal + recycledCanvasTotal,
  };
}

export async function listAdminUsers(
  params: PageParams & { role?: string; provider?: string },
  now = Date.now(),
): Promise<AdminPage<AdminUserSummary>> {
  const role = params.role?.trim() || undefined;
  const provider = params.provider?.trim() || undefined;
  const search = params.search.trim();

  if (role && role !== "admin" && role !== "user")
    return fail(400, "INVALID_ROLE", "角色筛选无效");
  if (provider && provider !== "local" && provider !== "oidc")
    return fail(400, "INVALID_PROVIDER", "登录方式筛选无效");
  const where = and(
    role === "admin" || role === "user"
      ? eq(tables.users.role, role)
      : undefined,
    provider === "local" || provider === "oidc"
      ? eq(tables.users.provider, provider)
      : undefined,
    search
      ? or(
          contains(tables.users.email, search),
          contains(tables.users.name, search),
          contains(tables.users.id, search),
        )
      : undefined,
  );
  const [totals, rows] = await db.batch([
    db.select({ total: count() }).from(tables.users).where(where),
    db
      .select(summaryColumns(now))
      .from(tables.users)
      .where(where)
      .orderBy(asc(tables.users.createdAt), asc(tables.users.id))
      .limit(params.pageSize)
      .offset(params.offset),
  ]);

  return {
    items: rows.map((row) => userSummary(row as UserSummaryRow)),
    total: totals[0]?.total ?? 0,
    page: params.page,
    pageSize: params.pageSize,
  };
}

export async function getAdminUserDetail(
  id: string,
  now = Date.now(),
): Promise<AdminUserDetail | null> {
  const [userRows, workspaceRows, canvasRows, sessionRows, libraryRows] =
    await db.batch([
      db
        .select(summaryColumns(now))
        .from(tables.users)
        .where(eq(tables.users.id, id))
        .limit(1),
      db
        .select(summaryColumnsForWorkspace())
        .from(tables.workspaces)
        .innerJoin(tables.users, eq(tables.workspaces.userId, tables.users.id))
        .where(eq(tables.workspaces.userId, id))
        .orderBy(asc(tables.workspaces.createdAt), asc(tables.workspaces.id)),
      db
        .select(canvasColumns())
        .from(tables.canvases)
        .innerJoin(
          tables.workspaces,
          eq(tables.canvases.workspaceId, tables.workspaces.id),
        )
        .innerJoin(tables.users, eq(tables.workspaces.userId, tables.users.id))
        .where(eq(tables.workspaces.userId, id))
        .orderBy(desc(tables.canvases.updatedAt), desc(tables.canvases.id))
        .limit(20),
      db
        .select(sessionColumns())
        .from(tables.sessions)
        .innerJoin(tables.users, eq(tables.sessions.userId, tables.users.id))
        .where(eq(tables.sessions.userId, id))
        .orderBy(
          desc(tables.sessions.expiresAt),
          asc(tables.sessions.tokenHash),
        ),
      db
        .select({
          userId: tables.libraries.userId,
          userEmail: tables.users.email,
          userName: tables.users.name,
          revision: tables.libraries.revision,
          objectKey: tables.libraries.objectKey,
          updatedAt: tables.libraries.updatedAt,
        })
        .from(tables.libraries)
        .innerJoin(tables.users, eq(tables.libraries.userId, tables.users.id))
        .where(eq(tables.libraries.userId, id))
        .limit(1),
    ]);
  const user = userRows[0];

  if (!user) return null;

  return {
    ...userSummary(user as UserSummaryRow),
    workspaces: workspaceRows.map((row) =>
      workspaceSummary(row as WorkspaceRow),
    ),
    recentCanvases: canvasRows.map((row) => canvasSummary(row as CanvasRow)),
    sessions: sessionRows.map((row) => sessionRecord(row as SessionRow, now)),
    library: libraryRows[0] ?? null,
  };
}

export async function updateAdminUser(
  id: string,
  patch: { name?: string; email?: string },
): Promise<AdminUserSummary | null> {
  const current = (
    await db
      .select({ id: tables.users.id })
      .from(tables.users)
      .where(eq(tables.users.id, id))
      .limit(1)
  )[0];

  if (!current) return null;
  const set: { name?: string; email?: string } = {};

  if (patch.name !== undefined) set.name = accountName(patch.name);
  if (patch.email !== undefined) {
    const email = emailAddress(patch.email);
    const conflict = (
      await db
        .select({ id: tables.users.id })
        .from(tables.users)
        .where(and(eq(tables.users.email, email), ne(tables.users.id, id)))
        .limit(1)
    )[0];

    if (conflict) return fail(409, "ACCOUNT_EXISTS", "邮箱已被其他账户使用");
    set.email = email;
  }

  if (set.name !== undefined || set.email !== undefined) {
    try {
      await db.update(tables.users).set(set).where(eq(tables.users.id, id));
    } catch (error) {
      if (String(error).includes("UNIQUE constraint failed"))
        return fail(409, "ACCOUNT_EXISTS", "邮箱已被其他账户使用");
      throw error;
    }
  }

  const row = (
    await db
      .select(summaryColumns(Date.now()))
      .from(tables.users)
      .where(eq(tables.users.id, id))
      .limit(1)
  )[0];

  return row ? userSummary(row as UserSummaryRow) : null;
}

export async function resetAdminUserPassword(
  id: string,
  passwordHash: string,
): Promise<boolean> {
  const current = (
    await db
      .select({ passwordHash: tables.users.passwordHash })
      .from(tables.users)
      .where(eq(tables.users.id, id))
      .limit(1)
  )[0];

  if (!current) return false;
  if (current.passwordHash === NO_PASSWORD)
    return fail(
      403,
      "AUTH_METHOD_DISABLED",
      "此账号通过 OIDC 登录，没有本地密码",
    );
  await db.batch([
    db
      .update(tables.users)
      .set({ passwordHash })
      .where(eq(tables.users.id, id)),
    db.delete(tables.sessions).where(eq(tables.sessions.userId, id)),
  ]);

  return true;
}

export async function revokeAdminUserSessions(userId: string): Promise<number> {
  const deleted = await db
    .delete(tables.sessions)
    .where(eq(tables.sessions.userId, userId))
    .returning({ tokenHash: tables.sessions.tokenHash });

  return deleted.length;
}

export async function deleteAdminUser(
  id: string,
  namespace?: RoomNamespace,
): Promise<boolean> {
  const current = (
    await db
      .select({ role: tables.users.role })
      .from(tables.users)
      .where(eq(tables.users.id, id))
      .limit(1)
  )[0];

  if (!current) return false;
  if (current.role === "admin")
    return fail(403, "ADMIN_PROTECTED", "不能删除管理员账户");
  const ownedCanvases = await db
    .select({
      id: tables.canvases.id,
      objectKey: tables.canvases.objectKey,
      syncMode: tables.canvases.syncMode,
    })
    .from(tables.canvases)
    .innerJoin(
      tables.workspaces,
      eq(tables.canvases.workspaceId, tables.workspaces.id),
    )
    .where(eq(tables.workspaces.userId, id));

  for (const canvas of ownedCanvases) {
    if (canvas.syncMode === "legacy") continue;
    try {
      await dispatchRoomCommand(
        namespace,
        canvas.id,
        { userId: id, name: "", admin: true },
        { type: "adminDelete" },
      );
      if (!namespace) await projectNodeRoom(canvas.id);
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== "ROOM_NOT_FOUND")
        throw error;
    }
  }

  const libraryRow = (
    await db
      .select({ objectKey: tables.libraries.objectKey })
      .from(tables.libraries)
      .where(eq(tables.libraries.userId, id))
      .limit(1)
  )[0];
  const keys = new Set(
    ownedCanvases.flatMap((canvas) =>
      canvas.objectKey ? [canvas.objectKey] : [],
    ),
  );

  if (libraryRow?.objectKey) keys.add(libraryRow.objectKey);
  await db.batch([
    db
      .delete(tables.sharedCanvases)
      .where(eq(tables.sharedCanvases.userId, id)),
    db.delete(tables.users).where(eq(tables.users.id, id)),
  ]);
  if (keys.size) await deleteSnapshots([...keys]);

  return true;
}

export async function listAdminSessions(
  params: PageParams & { userId?: string; status?: string },
  now = Date.now(),
): Promise<AdminPage<AdminSessionRecord>> {
  const userId = params.userId?.trim() || undefined;
  const status = params.status?.trim() || undefined;
  const search = params.search.trim();

  if (status && status !== "active" && status !== "expired")
    return fail(400, "INVALID_STATUS", "会话状态筛选无效");
  const where = and(
    userId ? eq(tables.sessions.userId, userId) : undefined,
    status === "active"
      ? gt(tables.sessions.expiresAt, now)
      : status === "expired"
        ? lte(tables.sessions.expiresAt, now)
        : undefined,
    search
      ? or(
          contains(tables.sessions.tokenHash, search),
          contains(tables.users.email, search),
          contains(tables.users.name, search),
        )
      : undefined,
  );
  const [totals, rows] = await db.batch([
    db
      .select({ total: count() })
      .from(tables.sessions)
      .innerJoin(tables.users, eq(tables.sessions.userId, tables.users.id))
      .where(where),
    db
      .select(sessionColumns())
      .from(tables.sessions)
      .innerJoin(tables.users, eq(tables.sessions.userId, tables.users.id))
      .where(where)
      .orderBy(desc(tables.sessions.expiresAt), asc(tables.sessions.tokenHash))
      .limit(params.pageSize)
      .offset(params.offset),
  ]);

  return {
    items: rows.map((row) => sessionRecord(row as SessionRow, now)),
    total: totals[0]?.total ?? 0,
    page: params.page,
    pageSize: params.pageSize,
  };
}

export async function deleteAdminSession(tokenHash: string): Promise<boolean> {
  const deleted = await db
    .delete(tables.sessions)
    .where(eq(tables.sessions.tokenHash, tokenHash))
    .returning({ tokenHash: tables.sessions.tokenHash });

  return deleted.length > 0;
}

export async function deleteAdminSessions(
  options: { tokenHashes?: string[]; expiredOnly?: boolean },
  now = Date.now(),
): Promise<number> {
  const conditions = [];

  if (options.tokenHashes?.length)
    conditions.push(inArray(tables.sessions.tokenHash, options.tokenHashes));
  if (options.expiredOnly) conditions.push(lte(tables.sessions.expiresAt, now));
  if (!conditions.length) return 0;
  const deleted = await db
    .delete(tables.sessions)
    .where(and(...conditions))
    .returning({ tokenHash: tables.sessions.tokenHash });

  return deleted.length;
}

export async function listAdminRateLimits(
  params: PageParams & { status?: string },
  now = Date.now(),
): Promise<AdminPage<AdminRateLimitRecord>> {
  const status = params.status?.trim() || undefined;
  const search = params.search.trim();

  if (status && status !== "active" && status !== "expired")
    return fail(400, "INVALID_STATUS", "限流状态筛选无效");
  const where = and(
    status === "active"
      ? gt(tables.rateLimits.expiresAt, now)
      : status === "expired"
        ? lte(tables.rateLimits.expiresAt, now)
        : undefined,
    search ? contains(tables.rateLimits.key, search) : undefined,
  );
  const [totals, rows] = await db.batch([
    db.select({ total: count() }).from(tables.rateLimits).where(where),
    db
      .select({
        key: tables.rateLimits.key,
        count: tables.rateLimits.count,
        expiresAt: tables.rateLimits.expiresAt,
      })
      .from(tables.rateLimits)
      .where(where)
      .orderBy(asc(tables.rateLimits.key))
      .limit(params.pageSize)
      .offset(params.offset),
  ]);

  return {
    items: rows.map((row) => ({
      ...row,
      expired: row.expiresAt <= now,
    })),
    total: totals[0]?.total ?? 0,
    page: params.page,
    pageSize: params.pageSize,
  };
}

export async function deleteAdminRateLimits(
  options: { key?: string; expiredOnly?: boolean; all?: boolean },
  now = Date.now(),
): Promise<number> {
  if (options.all) {
    const deleted = await db
      .delete(tables.rateLimits)
      .returning({ key: tables.rateLimits.key });

    return deleted.length;
  }

  const conditions = [];

  if (options.key !== undefined)
    conditions.push(eq(tables.rateLimits.key, options.key));
  if (options.expiredOnly)
    conditions.push(lte(tables.rateLimits.expiresAt, now));
  if (!conditions.length) return 0;
  const deleted = await db
    .delete(tables.rateLimits)
    .where(and(...conditions))
    .returning({ key: tables.rateLimits.key });

  return deleted.length;
}
