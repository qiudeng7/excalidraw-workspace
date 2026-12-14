import { db } from "@nuxthub/db";
import {
  and,
  asc,
  count,
  desc,
  eq,
  isNotNull,
  isNull,
  sql,
  type SQL,
} from "drizzle-orm";
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";
import type { H3Event } from "h3";
import type {
  AdminCanvasDetail,
  AdminCanvasPreview,
  AdminCanvasSummary,
  AdminCopyCanvasResult,
  AdminFolderSummary,
  AdminLibraryRecord,
  AdminPage,
  AdminResourceStatus,
  AdminWorkspaceDetail,
  AdminWorkspaceSummary,
} from "#shared/admin";
import type { CanvasScene, User } from "#shared/contracts";
import type { CanvasView } from "#shared/collaboration/types";
import { createCanvas } from "#server/db/canvases";
import { recycleFolderTree } from "#server/db/directory";
import {
  restoreDirectoryCanvas,
  restoreDirectoryFolder,
} from "#server/db/directory-restore";
import { recycleCanvas, recycleWorkspace } from "#server/db/recycle-bin";
import * as tables from "#server/db/schema";
import { hydrateView, projectMember } from "#server/collaboration/service";
import {
  roomCommand,
  type RoomNamespace,
} from "#server/collaboration/transport";
import { ApiError, fail } from "#server/utils/http";
import { purgeRecycleEntry, syncRecycleRooms } from "#server/utils/recycle-bin";
import { runBackground } from "#server/utils/request";
import {
  deleteSnapshots,
  readSnapshot,
  saveSnapshot,
} from "#server/utils/snapshots";
import { escapeLike, type PageParams } from "#server/utils/admin-query";

const EMPTY_SCENE: CanvasScene = { elements: [], appState: {}, files: {} };

interface WorkspaceJoinedRow {
  workspace: typeof tables.workspaces.$inferSelect;
  ownerEmail: string;
  ownerName: string;
  folderCount: number;
  canvasCount: number;
}

interface FolderJoinedRow {
  folder: typeof tables.folders.$inferSelect;
  workspace: typeof tables.workspaces.$inferSelect;
  ownerEmail: string;
  ownerName: string;
}

interface CanvasJoinedRow {
  canvas: typeof tables.canvases.$inferSelect;
  workspace: typeof tables.workspaces.$inferSelect;
  ownerEmail: string;
  ownerName: string;
}

interface RoomInspectResult {
  name: string;
  epoch: string;
  seq: number;
  deleted: boolean;
  recycledAt: string | null;
  members: unknown[];
  links: unknown[];
  versions: unknown[];
  files: unknown[];
}

const workspaceSelection = {
  workspace: tables.workspaces,
  ownerEmail: tables.users.email,
  ownerName: tables.users.name,
  folderCount: sql<number>`(SELECT COUNT(*) FROM folders WHERE folders.workspace_id = ${tables.workspaces.id})`,
  canvasCount: sql<number>`(SELECT COUNT(*) FROM canvases WHERE canvases.workspace_id = ${tables.workspaces.id})`,
};

const folderSelection = {
  folder: tables.folders,
  workspace: tables.workspaces,
  ownerEmail: tables.users.email,
  ownerName: tables.users.name,
};

const canvasSelection = {
  canvas: tables.canvases,
  workspace: tables.workspaces,
  ownerEmail: tables.users.email,
  ownerName: tables.users.name,
};

function searchCondition(search: string, columns: AnySQLiteColumn[]): SQL {
  const pattern = `%${escapeLike(search)}%`;
  const matches = columns.map(
    (column) => sql`${column} LIKE ${pattern} ESCAPE '\\'`,
  );

  return sql`(${sql.join(matches, sql` OR `)})`;
}

function workspaceStatus(row: typeof tables.workspaces.$inferSelect) {
  if (row.deleting === 1) return "purging" as const;
  if (row.deletedAt) return "recycled" as const;

  return "active" as const;
}

function folderStatus(
  row: typeof tables.folders.$inferSelect,
): AdminResourceStatus {
  if (row.purging === 1) return "purging";
  if (row.deletedAt) return "recycled";

  return "active";
}

function canvasStatus(
  row: typeof tables.canvases.$inferSelect,
): AdminResourceStatus {
  if (row.purging === 1) return "purging";
  if (row.deletedAt) return "recycled";

  return "active";
}

function adminPrincipal(user: User) {
  return { userId: user.id, name: user.name, admin: true };
}

function workspaceSummary(row: WorkspaceJoinedRow): AdminWorkspaceSummary {
  const { workspace } = row;

  return {
    id: workspace.id,
    name: workspace.name,
    userId: workspace.userId,
    ownerEmail: row.ownerEmail,
    ownerName: row.ownerName,
    catalogRevision: workspace.catalogRevision,
    folderCount: row.folderCount,
    canvasCount: row.canvasCount,
    status: workspaceStatus(workspace),
    deleting: workspace.deleting === 1,
    deletedAt: workspace.deletedAt,
    createdAt: workspace.createdAt,
    updatedAt: workspace.updatedAt,
  };
}

function folderSummary(row: FolderJoinedRow): AdminFolderSummary {
  const { folder, workspace } = row;

  return {
    id: folder.id,
    name: folder.name,
    workspaceId: folder.workspaceId,
    workspaceName: workspace.name,
    userId: workspace.userId,
    ownerEmail: row.ownerEmail,
    ownerName: row.ownerName,
    parentId: folder.parentId,
    position: folder.position,
    status: folderStatus(folder),
    deletedAt: folder.deletedAt,
    deleteBatchId: folder.deleteBatchId,
    createdAt: folder.createdAt,
    updatedAt: folder.updatedAt,
  };
}

function canvasSummary(row: CanvasJoinedRow): AdminCanvasSummary {
  const { canvas, workspace } = row;

  return {
    id: canvas.id,
    name: canvas.name,
    workspaceId: canvas.workspaceId,
    workspaceName: workspace.name,
    userId: workspace.userId,
    ownerEmail: row.ownerEmail,
    ownerName: row.ownerName,
    parentId: canvas.parentId,
    revision: canvas.revision,
    objectKey: canvas.objectKey,
    syncMode: canvas.syncMode,
    roomEpoch: canvas.roomEpoch,
    pinned: canvas.pinned,
    status: canvasStatus(canvas),
    deletedAt: canvas.deletedAt,
    createdAt: canvas.createdAt,
    updatedAt: canvas.updatedAt,
  };
}

async function workspaceJoined(id: string) {
  return (
    (
      await db
        .select(workspaceSelection)
        .from(tables.workspaces)
        .innerJoin(tables.users, eq(tables.users.id, tables.workspaces.userId))
        .where(eq(tables.workspaces.id, id))
        .limit(1)
    )[0] ?? null
  );
}

async function folderJoined(id: string) {
  return (
    (
      await db
        .select(folderSelection)
        .from(tables.folders)
        .innerJoin(
          tables.workspaces,
          eq(tables.workspaces.id, tables.folders.workspaceId),
        )
        .innerJoin(tables.users, eq(tables.users.id, tables.workspaces.userId))
        .where(eq(tables.folders.id, id))
        .limit(1)
    )[0] ?? null
  );
}

async function canvasJoined(id: string) {
  return (
    (
      await db
        .select(canvasSelection)
        .from(tables.canvases)
        .innerJoin(
          tables.workspaces,
          eq(tables.workspaces.id, tables.canvases.workspaceId),
        )
        .innerJoin(tables.users, eq(tables.users.id, tables.workspaces.userId))
        .where(eq(tables.canvases.id, id))
        .limit(1)
    )[0] ?? null
  );
}

function workspaceStatusCondition(status?: string) {
  if (status === "active")
    return and(
      eq(tables.workspaces.deleting, 0),
      isNull(tables.workspaces.deletedAt),
    );
  if (status === "recycled")
    return and(
      eq(tables.workspaces.deleting, 0),
      isNotNull(tables.workspaces.deletedAt),
    );
  if (status === "purging") return eq(tables.workspaces.deleting, 1);

  return undefined;
}

function folderStatusCondition(status?: string) {
  if (status === "active")
    return and(eq(tables.folders.purging, 0), isNull(tables.folders.deletedAt));
  if (status === "recycled")
    return and(
      eq(tables.folders.purging, 0),
      isNotNull(tables.folders.deletedAt),
    );
  if (status === "purging") return eq(tables.folders.purging, 1);

  return undefined;
}

function canvasStatusCondition(status?: string) {
  if (status === "active")
    return and(
      eq(tables.canvases.purging, 0),
      isNull(tables.canvases.deletedAt),
    );
  if (status === "recycled")
    return and(
      eq(tables.canvases.purging, 0),
      isNotNull(tables.canvases.deletedAt),
    );
  if (status === "purging") return eq(tables.canvases.purging, 1);

  return undefined;
}

export async function listAdminWorkspaces(
  params: PageParams & { userId?: string; status?: string },
): Promise<AdminPage<AdminWorkspaceSummary>> {
  const filters: (SQL | undefined)[] = [
    params.search
      ? searchCondition(params.search, [
          tables.workspaces.name,
          tables.users.email,
          tables.users.name,
        ])
      : undefined,
    params.userId ? eq(tables.workspaces.userId, params.userId) : undefined,
    workspaceStatusCondition(params.status),
  ];
  const where = and(...filters);
  const [rows, totals] = await db.batch([
    db
      .select(workspaceSelection)
      .from(tables.workspaces)
      .innerJoin(tables.users, eq(tables.users.id, tables.workspaces.userId))
      .where(where)
      .orderBy(desc(tables.workspaces.updatedAt), asc(tables.workspaces.id))
      .limit(params.pageSize)
      .offset(params.offset),
    db
      .select({ total: count() })
      .from(tables.workspaces)
      .innerJoin(tables.users, eq(tables.users.id, tables.workspaces.userId))
      .where(where),
  ]);

  return {
    items: rows.map(workspaceSummary),
    total: totals[0]?.total ?? 0,
    page: params.page,
    pageSize: params.pageSize,
  };
}

export async function getAdminWorkspaceDetail(
  id: string,
): Promise<AdminWorkspaceDetail | null> {
  const [workspaceRows, folderRows, canvasRows] = await db.batch([
    db
      .select(workspaceSelection)
      .from(tables.workspaces)
      .innerJoin(tables.users, eq(tables.users.id, tables.workspaces.userId))
      .where(eq(tables.workspaces.id, id))
      .limit(1),
    db
      .select(folderSelection)
      .from(tables.folders)
      .innerJoin(
        tables.workspaces,
        eq(tables.workspaces.id, tables.folders.workspaceId),
      )
      .innerJoin(tables.users, eq(tables.users.id, tables.workspaces.userId))
      .where(eq(tables.folders.workspaceId, id))
      .orderBy(desc(tables.folders.updatedAt), asc(tables.folders.id)),
    db
      .select(canvasSelection)
      .from(tables.canvases)
      .innerJoin(
        tables.workspaces,
        eq(tables.workspaces.id, tables.canvases.workspaceId),
      )
      .innerJoin(tables.users, eq(tables.users.id, tables.workspaces.userId))
      .where(eq(tables.canvases.workspaceId, id))
      .orderBy(desc(tables.canvases.updatedAt), asc(tables.canvases.id)),
  ]);
  const workspace = workspaceRows[0];

  if (!workspace) return null;

  return {
    ...workspaceSummary(workspace),
    folders: folderRows.map(folderSummary),
    canvases: canvasRows.map(canvasSummary),
  };
}

export async function adminRenameWorkspace(
  id: string,
  nextName: string,
): Promise<AdminWorkspaceSummary | null> {
  const now = new Date().toISOString();
  const updated = await db
    .update(tables.workspaces)
    .set({ name: nextName, updatedAt: now })
    .where(eq(tables.workspaces.id, id))
    .returning({ id: tables.workspaces.id });

  if (!updated.length) return null;
  const row = await workspaceJoined(id);

  return row ? workspaceSummary(row) : null;
}

export async function adminRecycleWorkspace(
  id: string,
  namespace?: RoomNamespace,
): Promise<AdminWorkspaceSummary | null> {
  const row = await workspaceJoined(id);

  if (!row || row.workspace.deletedAt !== null || row.workspace.deleting === 1)
    return null;
  const changed = await recycleWorkspace(id, row.workspace.userId);

  if (!changed) return null;
  await syncRecycleRooms(namespace, id);
  const updated = await workspaceJoined(id);

  return updated ? workspaceSummary(updated) : null;
}

export async function adminRestoreWorkspace(
  id: string,
  namespace?: RoomNamespace,
): Promise<AdminWorkspaceSummary | null> {
  const result = await db.batch([
    db
      .update(tables.canvases)
      .set({
        recycleRevision: sql`${tables.canvases.recycleRevision} + 1`,
        recyclePending: 1,
      })
      .where(
        and(
          eq(tables.canvases.workspaceId, id),
          eq(tables.canvases.purging, 0),
          sql`EXISTS (SELECT 1 FROM workspaces WHERE id = ${id}
            AND deleting = 0 AND deleted_at IS NOT NULL)`,
        ),
      ),
    db
      .update(tables.workspaces)
      .set({
        deletedAt: null,
        catalogRevision: sql`${tables.workspaces.catalogRevision} + 1`,
      })
      .where(
        and(
          eq(tables.workspaces.id, id),
          eq(tables.workspaces.deleting, 0),
          isNotNull(tables.workspaces.deletedAt),
        ),
      )
      .returning({ id: tables.workspaces.id }),
  ]);

  if (!result[1].length) return null;
  await syncRecycleRooms(namespace, id);
  const row = await workspaceJoined(id);

  return row ? workspaceSummary(row) : null;
}

export async function adminPurgeWorkspace(
  id: string,
  namespace?: RoomNamespace,
): Promise<boolean> {
  const now = new Date().toISOString();
  const rows = await db
    .update(tables.workspaces)
    .set({
      deleting: 1,
      deletedAt: sql`COALESCE(${tables.workspaces.deletedAt}, ${now})`,
    })
    .where(eq(tables.workspaces.id, id))
    .returning({ id: tables.workspaces.id });

  if (!rows.length) return false;
  await purgeRecycleEntry("workspace", id, namespace);

  return true;
}

export async function listAdminFolders(
  params: PageParams & {
    workspaceId?: string;
    userId?: string;
    status?: string;
  },
): Promise<AdminPage<AdminFolderSummary>> {
  const filters: (SQL | undefined)[] = [
    params.search
      ? searchCondition(params.search, [
          tables.folders.name,
          tables.workspaces.name,
          tables.users.email,
          tables.users.name,
        ])
      : undefined,
    params.workspaceId
      ? eq(tables.folders.workspaceId, params.workspaceId)
      : undefined,
    params.userId ? eq(tables.workspaces.userId, params.userId) : undefined,
    folderStatusCondition(params.status),
  ];
  const where = and(...filters);
  const [rows, totals] = await db.batch([
    db
      .select(folderSelection)
      .from(tables.folders)
      .innerJoin(
        tables.workspaces,
        eq(tables.workspaces.id, tables.folders.workspaceId),
      )
      .innerJoin(tables.users, eq(tables.users.id, tables.workspaces.userId))
      .where(where)
      .orderBy(desc(tables.folders.updatedAt), asc(tables.folders.id))
      .limit(params.pageSize)
      .offset(params.offset),
    db
      .select({ total: count() })
      .from(tables.folders)
      .innerJoin(
        tables.workspaces,
        eq(tables.workspaces.id, tables.folders.workspaceId),
      )
      .innerJoin(tables.users, eq(tables.users.id, tables.workspaces.userId))
      .where(where),
  ]);

  return {
    items: rows.map(folderSummary),
    total: totals[0]?.total ?? 0,
    page: params.page,
    pageSize: params.pageSize,
  };
}

export async function adminRenameFolder(
  id: string,
  nextName: string,
): Promise<AdminFolderSummary | null> {
  const row = await folderJoined(id);

  if (!row) return null;
  const now = new Date().toISOString();

  await db.batch([
    db
      .update(tables.folders)
      .set({ name: nextName, updatedAt: now })
      .where(eq(tables.folders.id, id)),
    db
      .update(tables.workspaces)
      .set({
        catalogRevision: sql`${tables.workspaces.catalogRevision} + 1`,
      })
      .where(eq(tables.workspaces.id, row.folder.workspaceId)),
  ]);
  const updated = await folderJoined(id);

  return updated ? folderSummary(updated) : null;
}

export async function adminRecycleFolder(
  id: string,
  namespace?: RoomNamespace,
): Promise<AdminFolderSummary | null> {
  const row = await folderJoined(id);

  if (
    !row ||
    row.folder.deletedAt !== null ||
    row.folder.purging === 1 ||
    row.workspace.deleting === 1 ||
    row.workspace.deletedAt !== null
  )
    return null;
  const result = await recycleFolderTree(
    id,
    row.folder.workspaceId,
    row.workspace.userId,
    row.workspace.catalogRevision,
  );

  if (!result) return null;
  for (const canvasId of result.affectedCanvasIds)
    await syncRecycleRooms(namespace, undefined, canvasId);
  const updated = await folderJoined(id);

  return updated ? folderSummary(updated) : null;
}

function isRestoreLocationError(error: unknown) {
  return (
    error instanceof ApiError && error.code === "RESTORE_LOCATION_REQUIRED"
  );
}

async function restoreFolderWithRootFallback(id: string, ownerId: string) {
  try {
    return await restoreDirectoryFolder(id, ownerId, {});
  } catch (error) {
    if (!isRestoreLocationError(error)) throw error;

    return restoreDirectoryFolder(id, ownerId, { parentId: null });
  }
}

async function restoreCanvasWithRootFallback(id: string, ownerId: string) {
  try {
    return await restoreDirectoryCanvas(id, ownerId, {});
  } catch (error) {
    if (!isRestoreLocationError(error)) throw error;

    return restoreDirectoryCanvas(id, ownerId, { parentId: null });
  }
}

async function restoreExpiredFolderBatch(row: FolderJoinedRow) {
  const { folder, workspace } = row;
  const batchId = folder.deleteBatchId;

  if (!batchId || folder.deletedAt === null || folder.purging === 1)
    return null;
  if (workspace.deleting === 1 || workspace.deletedAt !== null) return null;
  const subtree = await db
    .select({ id: tables.folders.id, parentId: tables.folders.parentId })
    .from(tables.folders)
    .where(
      and(
        eq(tables.folders.workspaceId, workspace.id),
        eq(tables.folders.deleteBatchId, batchId),
        eq(tables.folders.purging, 0),
        isNotNull(tables.folders.deletedAt),
      ),
    );

  if (!subtree.some((item) => item.id === folder.id)) return null;
  const depths = new Map([[folder.id, 1]]);
  let subtreeDepth = 1;

  for (let pass = 0; pass < 5; pass += 1) {
    let found = false;

    for (const item of subtree) {
      if (!item.parentId || !depths.has(item.parentId) || depths.has(item.id))
        continue;
      const depth = depths.get(item.parentId)! + 1;

      depths.set(item.id, depth);
      subtreeDepth = Math.max(subtreeDepth, depth);
      found = true;
    }

    if (!found) break;
  }

  let parentId = folder.parentId;
  let parentDepth = 0;
  let cursor: string | null = parentId;
  let steps = 0;

  while (cursor && steps < 5) {
    const parent = (
      await db
        .select({ parentId: tables.folders.parentId })
        .from(tables.folders)
        .where(
          and(
            eq(tables.folders.id, cursor),
            eq(tables.folders.workspaceId, workspace.id),
            isNull(tables.folders.deletedAt),
            eq(tables.folders.purging, 0),
          ),
        )
        .limit(1)
    )[0];

    if (!parent) {
      parentId = null;
      parentDepth = 0;
      cursor = null;
      break;
    }

    parentDepth += 1;
    steps += 1;
    cursor = parent.parentId;
  }

  if (cursor) {
    parentId = null;
    parentDepth = 0;
  }

  if (parentDepth + subtreeDepth > 5) parentId = null;
  const revision = workspace.catalogRevision;
  const activeWorkspace = sql`EXISTS (SELECT 1 FROM workspaces WHERE id = ${workspace.id}
    AND user_id = ${workspace.userId} AND catalog_revision = ${revision}
    AND deleting = 0 AND deleted_at IS NULL)`;
  const result = await db.batch([
    db
      .update(tables.folders)
      .set({ deletedAt: null, deleteBatchId: null })
      .where(
        and(
          eq(tables.folders.workspaceId, workspace.id),
          eq(tables.folders.deleteBatchId, batchId),
          eq(tables.folders.purging, 0),
          isNotNull(tables.folders.deletedAt),
          activeWorkspace,
        ),
      )
      .returning({ id: tables.folders.id }),
    db
      .update(tables.canvases)
      .set({
        deletedAt: null,
        deleteBatchId: null,
        recycleRevision: sql`${tables.canvases.recycleRevision} + 1`,
        recyclePending: 1,
      })
      .where(
        and(
          eq(tables.canvases.workspaceId, workspace.id),
          eq(tables.canvases.deleteBatchId, batchId),
          eq(tables.canvases.purging, 0),
          isNotNull(tables.canvases.deletedAt),
          activeWorkspace,
        ),
      )
      .returning({ id: tables.canvases.id }),
    db
      .update(tables.folders)
      .set({ parentId })
      .where(
        and(
          eq(tables.folders.id, folder.id),
          isNull(tables.folders.deletedAt),
          isNull(tables.folders.deleteBatchId),
          eq(tables.folders.purging, 0),
          activeWorkspace,
        ),
      ),
    db
      .update(tables.workspaces)
      .set({
        catalogRevision: sql`${tables.workspaces.catalogRevision} + 1`,
      })
      .where(
        and(
          eq(tables.workspaces.id, workspace.id),
          eq(tables.workspaces.userId, workspace.userId),
          eq(tables.workspaces.catalogRevision, revision),
          eq(tables.workspaces.deleting, 0),
          isNull(tables.workspaces.deletedAt),
          sql`EXISTS (SELECT 1 FROM folders WHERE id = ${folder.id}
            AND deleted_at IS NULL)`,
        ),
      )
      .returning({ id: tables.workspaces.id }),
  ]);

  if (!result[0].some((item) => item.id === folder.id)) return null;
  if (!result[3].length) return null;

  return result[1].map((item) => item.id);
}

export async function adminRestoreFolder(
  id: string,
  namespace?: RoomNamespace,
): Promise<AdminFolderSummary | null> {
  const row = await folderJoined(id);

  if (
    !row ||
    row.folder.deletedAt === null ||
    row.folder.purging === 1 ||
    row.workspace.deleting === 1 ||
    row.workspace.deletedAt !== null
  )
    return null;
  const restored = await restoreFolderWithRootFallback(
    id,
    row.workspace.userId,
  );

  if (restored) {
    for (const canvasId of restored.restoredCanvasIds)
      await syncRecycleRooms(namespace, undefined, canvasId);
  } else {
    const current = await folderJoined(id);

    if (
      !current ||
      current.folder.deletedAt === null ||
      current.folder.purging === 1
    )
      return null;
    const canvasIds = await restoreExpiredFolderBatch(current);

    if (!canvasIds) return null;
    for (const canvasId of canvasIds)
      await syncRecycleRooms(namespace, undefined, canvasId);
  }

  const updated = await folderJoined(id);

  return updated ? folderSummary(updated) : null;
}

export async function adminPurgeFolder(
  id: string,
  namespace?: RoomNamespace,
): Promise<boolean> {
  let row = await folderJoined(id);

  if (!row) return false;
  if (row.folder.deletedAt === null) {
    if (row.folder.purging === 1) return false;
    if (row.workspace.deleting === 1 || row.workspace.deletedAt !== null)
      return false;
    const recycled = await recycleFolderTree(
      id,
      row.folder.workspaceId,
      row.workspace.userId,
      row.workspace.catalogRevision,
    );

    if (!recycled) return false;
    row = await folderJoined(id);
    if (!row) return false;
  }

  const batchId = row.folder.deleteBatchId;

  if (!batchId) return false;
  await db.batch([
    db
      .update(tables.folders)
      .set({ purging: 1 })
      .where(
        and(
          eq(tables.folders.workspaceId, row.folder.workspaceId),
          eq(tables.folders.deleteBatchId, batchId),
        ),
      ),
    db
      .update(tables.canvases)
      .set({ purging: 1 })
      .where(
        and(
          eq(tables.canvases.workspaceId, row.folder.workspaceId),
          eq(tables.canvases.deleteBatchId, batchId),
        ),
      ),
  ]);
  await purgeRecycleEntry("folder", id, namespace);

  return true;
}

export async function listAdminCanvases(
  params: PageParams & {
    workspaceId?: string;
    userId?: string;
    syncMode?: string;
    status?: string;
  },
): Promise<AdminPage<AdminCanvasSummary>> {
  const filters: (SQL | undefined)[] = [
    params.search
      ? searchCondition(params.search, [
          tables.canvases.name,
          tables.workspaces.name,
          tables.users.email,
          tables.users.name,
        ])
      : undefined,
    params.workspaceId
      ? eq(tables.canvases.workspaceId, params.workspaceId)
      : undefined,
    params.userId ? eq(tables.workspaces.userId, params.userId) : undefined,
    params.syncMode === "legacy" ||
    params.syncMode === "preparing" ||
    params.syncMode === "collaborative"
      ? eq(tables.canvases.syncMode, params.syncMode)
      : undefined,
    canvasStatusCondition(params.status),
  ];
  const where = and(...filters);
  const [rows, totals] = await db.batch([
    db
      .select(canvasSelection)
      .from(tables.canvases)
      .innerJoin(
        tables.workspaces,
        eq(tables.workspaces.id, tables.canvases.workspaceId),
      )
      .innerJoin(tables.users, eq(tables.users.id, tables.workspaces.userId))
      .where(where)
      .orderBy(desc(tables.canvases.updatedAt), asc(tables.canvases.id))
      .limit(params.pageSize)
      .offset(params.offset),
    db
      .select({ total: count() })
      .from(tables.canvases)
      .innerJoin(
        tables.workspaces,
        eq(tables.workspaces.id, tables.canvases.workspaceId),
      )
      .innerJoin(tables.users, eq(tables.users.id, tables.workspaces.userId))
      .where(where),
  ]);

  return {
    items: rows.map(canvasSummary),
    total: totals[0]?.total ?? 0,
    page: params.page,
    pageSize: params.pageSize,
  };
}

export async function getAdminCanvasDetail(
  id: string,
  event: H3Event,
  adminUser: User,
): Promise<AdminCanvasDetail | null> {
  const row = await canvasJoined(id);

  if (!row) return null;
  let hasRoom = false;
  let roomSummary: AdminCanvasDetail["roomSummary"] = null;

  if (row.canvas.syncMode !== "legacy") {
    try {
      const room = await roomCommand<RoomInspectResult>(
        event,
        id,
        adminPrincipal(adminUser),
        { type: "adminInspect" },
      );

      hasRoom = true;
      roomSummary = {
        epoch: room.epoch,
        seq: room.seq,
        memberCount: room.members.length,
        linkCount: room.links.length,
        versionCount: room.versions.length,
        fileCount: room.files.length,
        deleted: room.deleted,
        recycledAt: room.recycledAt,
      };
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== "ROOM_NOT_FOUND")
        throw error;
    }
  }

  return {
    ...canvasSummary(row),
    migrationEpoch: row.canvas.migrationEpoch,
    recycleRevision: row.canvas.recycleRevision,
    recyclePending: row.canvas.recyclePending === 1,
    hasRoom,
    roomSummary,
  };
}

export async function adminRenameCanvas(
  id: string,
  nextName: string,
  event: H3Event,
  adminUser: User,
): Promise<AdminCanvasSummary | null> {
  const now = new Date().toISOString();
  const updated = await db
    .update(tables.canvases)
    .set({ name: nextName, updatedAt: now })
    .where(eq(tables.canvases.id, id))
    .returning({ syncMode: tables.canvases.syncMode });

  if (!updated.length) return null;
  if (updated[0]!.syncMode === "collaborative") {
    await roomCommand(event, id, adminPrincipal(adminUser), {
      type: "adminRename",
      name: nextName,
    });
    await projectMember(event, id);
  }

  const row = await canvasJoined(id);

  return row ? canvasSummary(row) : null;
}

export async function adminRecycleCanvas(
  id: string,
  namespace?: RoomNamespace,
): Promise<AdminCanvasSummary | null> {
  const row = await canvasJoined(id);

  if (
    !row ||
    row.canvas.deletedAt !== null ||
    row.canvas.purging === 1 ||
    row.workspace.deleting === 1 ||
    row.workspace.deletedAt !== null
  )
    return null;
  const changed = await recycleCanvas(
    id,
    row.workspace.userId,
    row.canvas.workspaceId,
    row.workspace.catalogRevision,
  );

  if (!changed) return null;
  await syncRecycleRooms(namespace, undefined, id);
  const updated = await canvasJoined(id);

  return updated ? canvasSummary(updated) : null;
}

async function usableCanvasParent(
  workspaceId: string,
  parentId: string | null,
) {
  if (!parentId) return null;
  const parent = (
    await db
      .select({ id: tables.folders.id })
      .from(tables.folders)
      .where(
        and(
          eq(tables.folders.id, parentId),
          eq(tables.folders.workspaceId, workspaceId),
          isNull(tables.folders.deletedAt),
          eq(tables.folders.purging, 0),
        ),
      )
      .limit(1)
  )[0];

  return parent ? parentId : null;
}

async function restoreExpiredCanvas(row: CanvasJoinedRow) {
  const { canvas, workspace } = row;

  if (canvas.deletedAt === null || canvas.purging === 1) return false;
  if (workspace.deleting === 1 || workspace.deletedAt !== null) return false;
  const parentId = await usableCanvasParent(workspace.id, canvas.parentId);
  const revision = workspace.catalogRevision;
  const result = await db.batch([
    db
      .update(tables.canvases)
      .set({
        deletedAt: null,
        deleteBatchId: null,
        parentId,
        recycleRevision: sql`${tables.canvases.recycleRevision} + 1`,
        recyclePending: 1,
      })
      .where(
        and(
          eq(tables.canvases.id, canvas.id),
          eq(tables.canvases.workspaceId, workspace.id),
          eq(tables.canvases.purging, 0),
          isNotNull(tables.canvases.deletedAt),
          sql`EXISTS (SELECT 1 FROM workspaces WHERE id = ${workspace.id}
            AND user_id = ${workspace.userId} AND catalog_revision = ${revision}
            AND deleting = 0 AND deleted_at IS NULL)`,
        ),
      )
      .returning({ id: tables.canvases.id }),
    db
      .update(tables.workspaces)
      .set({
        catalogRevision: sql`${tables.workspaces.catalogRevision} + 1`,
      })
      .where(
        and(
          eq(tables.workspaces.id, workspace.id),
          eq(tables.workspaces.userId, workspace.userId),
          eq(tables.workspaces.catalogRevision, revision),
          eq(tables.workspaces.deleting, 0),
          isNull(tables.workspaces.deletedAt),
          sql`EXISTS (SELECT 1 FROM canvases WHERE id = ${canvas.id}
            AND deleted_at IS NULL)`,
        ),
      )
      .returning({ id: tables.workspaces.id }),
  ]);

  return result[0].length > 0 && result[1].length > 0;
}

export async function adminRestoreCanvas(
  id: string,
  namespace?: RoomNamespace,
): Promise<AdminCanvasSummary | null> {
  const row = await canvasJoined(id);

  if (
    !row ||
    row.canvas.deletedAt === null ||
    row.canvas.purging === 1 ||
    row.workspace.deleting === 1 ||
    row.workspace.deletedAt !== null
  )
    return null;
  const restored = await restoreCanvasWithRootFallback(
    id,
    row.workspace.userId,
  );

  if (!restored) {
    const current = await canvasJoined(id);

    if (!current) return null;
    if (!(await restoreExpiredCanvas(current))) return null;
  }

  await syncRecycleRooms(namespace, undefined, id);
  const updated = await canvasJoined(id);

  return updated ? canvasSummary(updated) : null;
}

export async function adminPurgeCanvas(
  id: string,
  namespace?: RoomNamespace,
): Promise<boolean> {
  const now = new Date().toISOString();
  const rows = await db
    .update(tables.canvases)
    .set({
      purging: 1,
      deletedAt: sql`COALESCE(${tables.canvases.deletedAt}, ${now})`,
    })
    .where(eq(tables.canvases.id, id))
    .returning({ id: tables.canvases.id });

  if (!rows.length) return false;
  await purgeRecycleEntry("canvas", id, namespace);

  return true;
}

export async function adminPreviewCanvas(
  id: string,
  event: H3Event,
  adminUser: User,
): Promise<AdminCanvasPreview> {
  const row = await canvasJoined(id);

  if (!row) return fail(404, "NOT_FOUND", "画布不存在");
  if (row.canvas.purging === 1 || row.workspace.deleting === 1)
    return fail(410, "CANVAS_DELETED", "画布已删除");
  const canvas: AdminCanvasPreview["canvas"] = {
    id: row.canvas.id,
    name: row.canvas.name,
    workspaceId: row.canvas.workspaceId,
    workspaceName: row.workspace.name,
    userId: row.workspace.userId,
    ownerName: row.ownerName,
    ownerEmail: row.ownerEmail,
    syncMode: row.canvas.syncMode,
    status: canvasStatus(row.canvas),
    updatedAt: row.canvas.updatedAt,
  };

  if (row.canvas.syncMode === "legacy")
    return {
      canvas,
      scene: (await readSnapshot(
        row.canvas.objectKey,
        EMPTY_SCENE,
      )) as CanvasScene,
    };

  let view: CanvasView;

  try {
    view = await roomCommand<CanvasView>(event, id, adminPrincipal(adminUser), {
      type: "adminView",
    });
  } catch (error) {
    if (
      row.canvas.syncMode === "preparing" &&
      error instanceof ApiError &&
      error.code === "ROOM_NOT_FOUND"
    )
      return {
        canvas,
        scene: (await readSnapshot(
          row.canvas.objectKey,
          EMPTY_SCENE,
        )) as CanvasScene,
      };
    throw error;
  }

  const hydrated = await hydrateView(view);

  return {
    canvas: { ...canvas, name: view.name },
    scene: {
      elements: hydrated.scene.elements,
      appState: hydrated.scene.appState,
      files: hydrated.scene.files,
    },
  };
}

export async function adminCopyCanvasToWorkspace(
  sourceCanvasId: string,
  targetWorkspaceId: string,
  customName: string | undefined,
  event: H3Event,
  adminUser: User,
): Promise<AdminCopyCanvasResult> {
  const target = (
    await db
      .select({
        id: tables.workspaces.id,
        catalogRevision: tables.workspaces.catalogRevision,
      })
      .from(tables.workspaces)
      .where(
        and(
          eq(tables.workspaces.id, targetWorkspaceId),
          eq(tables.workspaces.userId, adminUser.id),
          eq(tables.workspaces.deleting, 0),
          isNull(tables.workspaces.deletedAt),
        ),
      )
      .limit(1)
  )[0];

  if (!target) return fail(404, "NOT_FOUND", "目标工作区不存在");
  const preview = await adminPreviewCanvas(sourceCanvasId, event, adminUser);
  const requested = customName?.trim() || `${preview.canvas.name}（副本）`;
  const title = Array.from(requested).slice(0, 100).join("");
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const changed = await createCanvas(
    id,
    target.id,
    adminUser.id,
    title,
    now,
    target.catalogRevision,
  );

  if (!changed)
    return fail(409, "CATALOG_CONFLICT", "目标工作区已更新，请重试");
  let saved;

  try {
    saved = await saveSnapshot(
      event,
      adminUser,
      "canvas",
      id,
      { revision: 0, objectKey: null },
      0,
      preview.scene,
    );
  } catch (error) {
    await db.batch([
      db
        .update(tables.workspaces)
        .set({
          catalogRevision: sql`${tables.workspaces.catalogRevision} + 1`,
        })
        .where(
          and(
            eq(tables.workspaces.id, target.id),
            sql`EXISTS (SELECT 1 FROM canvases WHERE id = ${id}
              AND revision = 0 AND object_key IS NULL)`,
          ),
        ),
      db
        .delete(tables.canvases)
        .where(
          and(
            eq(tables.canvases.id, id),
            eq(tables.canvases.revision, 0),
            isNull(tables.canvases.objectKey),
          ),
        ),
    ]);
    throw error;
  }

  return {
    canvas: {
      id,
      workspaceId: target.id,
      name: title,
      revision: saved.revision,
      createdAt: now,
      updatedAt: saved.updatedAt,
    },
  };
}

export async function listAdminLibraries(
  params: PageParams,
): Promise<AdminPage<AdminLibraryRecord>> {
  const where = params.search
    ? searchCondition(params.search, [tables.users.email, tables.users.name])
    : undefined;
  const selection = {
    userId: tables.libraries.userId,
    userEmail: tables.users.email,
    userName: tables.users.name,
    revision: tables.libraries.revision,
    objectKey: tables.libraries.objectKey,
    updatedAt: tables.libraries.updatedAt,
  };
  const [rows, totals] = await db.batch([
    db
      .select(selection)
      .from(tables.libraries)
      .innerJoin(tables.users, eq(tables.users.id, tables.libraries.userId))
      .where(where)
      .orderBy(desc(tables.libraries.updatedAt), asc(tables.libraries.userId))
      .limit(params.pageSize)
      .offset(params.offset),
    db
      .select({ total: count() })
      .from(tables.libraries)
      .innerJoin(tables.users, eq(tables.users.id, tables.libraries.userId))
      .where(where),
  ]);

  return {
    items: rows,
    total: totals[0]?.total ?? 0,
    page: params.page,
    pageSize: params.pageSize,
  };
}

export async function adminResetLibrary(
  userId: string,
  event: H3Event,
): Promise<AdminLibraryRecord | null> {
  const row = (
    await db
      .select({
        userId: tables.libraries.userId,
        userEmail: tables.users.email,
        userName: tables.users.name,
        revision: tables.libraries.revision,
        objectKey: tables.libraries.objectKey,
        updatedAt: tables.libraries.updatedAt,
      })
      .from(tables.libraries)
      .innerJoin(tables.users, eq(tables.users.id, tables.libraries.userId))
      .where(eq(tables.libraries.userId, userId))
      .limit(1)
  )[0];

  if (!row) return null;
  const now = new Date().toISOString();
  const updated = await db
    .update(tables.libraries)
    .set({
      objectKey: null,
      revision: sql`${tables.libraries.revision} + 1`,
      updatedAt: now,
    })
    .where(eq(tables.libraries.userId, userId))
    .returning({ revision: tables.libraries.revision });

  if (!updated.length) return null;
  if (row.objectKey) runBackground(event, deleteSnapshots([row.objectKey]));

  return {
    ...row,
    objectKey: null,
    revision: updated[0]!.revision,
    updatedAt: now,
  };
}
