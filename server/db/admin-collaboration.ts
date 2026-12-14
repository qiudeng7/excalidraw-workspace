import { db } from "@nuxthub/db";
import { blob } from "@nuxthub/blob";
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
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";
import { getQuery, type H3Event } from "h3";
import type { RoomBackup } from "#shared/collaboration/backup";
import type {
  FileReference,
  Member,
  Principal,
  PublishedVersion,
  RoomState,
  ShareLink,
} from "#shared/collaboration/types";
import type {
  AdminCanvasSessionRecord,
  AdminPage,
  AdminRecycleBinItem,
  AdminRoomDetail,
  AdminRoomLink,
  AdminRoomMember,
  AdminRoomSummary,
  AdminRoomVersion,
} from "#shared/admin";
import type { User } from "#shared/contracts";
import { referencedRoomObjects } from "#server/collaboration/garbage-collection";
import { projectMember } from "#server/collaboration/service";
import {
  roomCommand,
  type RoomNamespace,
} from "#server/collaboration/transport";
import {
  adminPurgeCanvas,
  adminPurgeFolder,
  adminPurgeWorkspace,
  adminRestoreCanvas,
  adminRestoreFolder,
  adminRestoreWorkspace,
} from "#server/db/admin-content";
import { recycleExpiry } from "#server/db/recycle-bin";
import * as tables from "#server/db/schema";
import { escapeLike, type PageParams } from "#server/utils/admin-query";
import { ApiError, fail, json } from "#server/utils/http";

interface RoomInspectResult {
  name: string;
  epoch: string;
  seq: number;
  accessRevision: number;
  deleted: boolean;
  recycledAt: string | null;
  elementCount: number;
  members: Member[];
  links: Omit<ShareLink, "secretHash">[];
  versions: PublishedVersion[];
  files: FileReference[];
}

interface RoomListRow {
  canvas: {
    id: string;
    name: string;
    workspaceId: string;
    syncMode: "legacy" | "preparing" | "collaborative";
    updatedAt: string;
  };
  workspaceName: string;
  ownerId: string;
  ownerEmail: string;
  ownerName: string;
}

interface SessionJoinedRow {
  session: typeof tables.canvasSessions.$inferSelect;
  canvasName: string;
  workspaceId: string;
  ownerId: string;
  ownerEmail: string;
  ownerName: string;
}

export type AdminRecycleBinKind = AdminRecycleBinItem["kind"];

export interface AdminRecycleBinBatchResult {
  action: "restore" | "purge";
  succeeded: number;
  failed: {
    kind: AdminRecycleBinKind;
    id: string;
    code: string;
    message: string;
  }[];
}

const roomListSelection = {
  canvas: {
    id: tables.canvases.id,
    name: tables.canvases.name,
    workspaceId: tables.canvases.workspaceId,
    syncMode: tables.canvases.syncMode,
    updatedAt: tables.canvases.updatedAt,
  },
  workspaceName: tables.workspaces.name,
  ownerId: tables.workspaces.userId,
  ownerEmail: tables.users.email,
  ownerName: tables.users.name,
};

const roomDetailSelection = {
  canvasId: tables.canvases.id,
  workspaceId: tables.canvases.workspaceId,
  workspaceName: tables.workspaces.name,
  ownerId: tables.workspaces.userId,
  ownerEmail: tables.users.email,
  ownerName: tables.users.name,
};

const sessionSelection = {
  session: tables.canvasSessions,
  canvasName: tables.canvases.name,
  workspaceId: tables.canvases.workspaceId,
  ownerId: tables.workspaces.userId,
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

function adminPrincipal(user: User): Principal {
  return { userId: user.id, name: user.name, admin: true };
}

function roomSyncMode(
  mode: RoomListRow["canvas"]["syncMode"],
): AdminRoomSummary["syncMode"] {
  if (mode === "legacy") throw new Error("画布不是协作模式");

  return mode;
}

function roomStatus(room: {
  deleted: boolean;
  recycledAt?: string | null;
}): AdminRoomSummary["roomStatus"] {
  if (room.deleted) return "deleted";
  if (room.recycledAt) return "recycled";

  return "active";
}

function roomListStatusCondition(status?: string) {
  if (status === "active")
    return and(
      eq(tables.canvases.purging, 0),
      isNull(tables.canvases.deletedAt),
      eq(tables.workspaces.deleting, 0),
      isNull(tables.workspaces.deletedAt),
    );
  if (status === "recycled")
    return and(
      eq(tables.canvases.purging, 0),
      eq(tables.workspaces.deleting, 0),
      or(
        isNotNull(tables.canvases.deletedAt),
        isNotNull(tables.workspaces.deletedAt),
      ),
    );
  if (status === "deleted")
    return or(
      eq(tables.canvases.purging, 1),
      eq(tables.workspaces.deleting, 1),
    );

  return undefined;
}

function roomSummaryBase(row: RoomListRow) {
  return {
    canvasId: row.canvas.id,
    name: row.canvas.name,
    workspaceId: row.canvas.workspaceId,
    workspaceName: row.workspaceName,
    ownerId: row.ownerId,
    ownerEmail: row.ownerEmail,
    ownerName: row.ownerName,
    syncMode: roomSyncMode(row.canvas.syncMode),
    updatedAt: row.canvas.updatedAt,
  };
}

function unavailableRoomSummary(row: RoomListRow): AdminRoomSummary {
  return {
    ...roomSummaryBase(row),
    epoch: null,
    seq: null,
    memberCount: null,
    linkCount: null,
    versionCount: null,
    fileCount: null,
    roomStatus: "unavailable",
  };
}

function parseRoomState(raw: string): RoomState | null {
  try {
    const value: unknown = JSON.parse(raw);

    return value && typeof value === "object" ? (value as RoomState) : null;
  } catch (error) {
    console.warn(
      "无法解析协作房间状态",
      error instanceof Error ? error.message : "unknown",
    );

    return null;
  }
}

function inspectedRoomSummary(
  row: RoomListRow,
  room: RoomInspectResult,
): AdminRoomSummary {
  return {
    ...roomSummaryBase(row),
    name: room.name,
    epoch: room.epoch,
    seq: room.seq,
    memberCount: room.members.length,
    linkCount: room.links.length,
    versionCount: room.versions.length,
    fileCount: room.files.length,
    roomStatus: roomStatus(room),
  };
}

function storedRoomSummary(
  row: RoomListRow,
  room: RoomState,
): AdminRoomSummary {
  return {
    ...roomSummaryBase(row),
    name: room.name,
    epoch: room.epoch,
    seq: room.seq,
    memberCount: room.members.length,
    linkCount: room.links.length,
    versionCount: room.versions.length,
    fileCount: Object.keys(room.scene.files).length,
    roomStatus: roomStatus(room),
  };
}

export async function listAdminRooms(
  params: PageParams & { ownerId?: string; status?: string },
  event: H3Event,
  adminUser: User,
): Promise<AdminPage<AdminRoomSummary>> {
  const filters: (SQL | undefined)[] = [
    inArray(tables.canvases.syncMode, ["collaborative", "preparing"]),
    params.search
      ? searchCondition(params.search, [
          tables.canvases.name,
          tables.workspaces.name,
          tables.users.email,
          tables.users.name,
        ])
      : undefined,
    params.ownerId ? eq(tables.workspaces.userId, params.ownerId) : undefined,
    roomListStatusCondition(params.status),
  ];
  const where = and(...filters);
  const [rows, totals] = await db.batch([
    db
      .select(roomListSelection)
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
  let items: AdminRoomSummary[];

  if (!event.context.cloudflare?.env?.CANVAS_ROOMS) {
    const roomRows = rows.length
      ? await db
          .select({
            id: tables.collaborationRooms.id,
            state: tables.collaborationRooms.state,
          })
          .from(tables.collaborationRooms)
          .where(
            inArray(
              tables.collaborationRooms.id,
              rows.map((row) => row.canvas.id),
            ),
          )
      : [];
    const rooms = new Map(
      roomRows.map((row) => [row.id, parseRoomState(row.state)]),
    );

    items = rows.map((row) => {
      const room = rooms.get(row.canvas.id);

      return room ? storedRoomSummary(row, room) : unavailableRoomSummary(row);
    });
  } else {
    const actor = adminPrincipal(adminUser);

    items = await Promise.all(
      rows.map(async (row) => {
        try {
          const room = await roomCommand<RoomInspectResult>(
            event,
            row.canvas.id,
            actor,
            { type: "adminInspect" },
          );

          return inspectedRoomSummary(row, room);
        } catch (error) {
          console.warn(
            "读取协作房间失败",
            row.canvas.id,
            error instanceof Error ? error.message : "unknown",
          );

          return unavailableRoomSummary(row);
        }
      }),
    );
  }

  return {
    items,
    total: totals[0]?.total ?? 0,
    page: params.page,
    pageSize: params.pageSize,
  };
}

export async function getAdminRoomDetail(
  canvasId: string,
  event: H3Event,
  adminUser: User,
): Promise<AdminRoomDetail> {
  const row = (
    await db
      .select(roomDetailSelection)
      .from(tables.canvases)
      .innerJoin(
        tables.workspaces,
        eq(tables.workspaces.id, tables.canvases.workspaceId),
      )
      .innerJoin(tables.users, eq(tables.users.id, tables.workspaces.userId))
      .where(eq(tables.canvases.id, canvasId))
      .limit(1)
  )[0];

  if (!row) return fail(404, "NOT_FOUND", "画布不存在");
  let room: RoomInspectResult;

  try {
    room = await roomCommand<RoomInspectResult>(
      event,
      canvasId,
      adminPrincipal(adminUser),
      { type: "adminInspect" },
    );
  } catch (error) {
    if (error instanceof ApiError && error.code === "ROOM_NOT_FOUND")
      return fail(404, "ROOM_NOT_FOUND", "协作房间不存在");
    throw error;
  }

  const members: AdminRoomMember[] = room.members.map((member) => ({
    id: member.id,
    userId: member.userId,
    name: member.name,
    role: member.role,
    viewMode: member.viewMode,
    ...(member.snapshotId ? { snapshotId: member.snapshotId } : {}),
  }));
  const links: AdminRoomLink[] = room.links.map((link) => ({
    id: link.id,
    role: link.role,
    viewMode: link.viewMode,
    ...(link.snapshotId ? { snapshotId: link.snapshotId } : {}),
    requireLogin: link.requireLogin,
    expiresAt: link.expiresAt,
  }));
  const versions: AdminRoomVersion[] = room.versions.map((version) => ({
    id: version.id,
    label: version.label,
    name: version.name,
    epoch: version.epoch,
    seq: version.seq,
    createdAt: version.createdAt,
    createdBy: version.createdBy,
    sceneKey: version.sceneKey,
    fileCount: Object.keys(version.files).length,
  }));

  return {
    canvasId,
    name: room.name,
    workspaceId: row.workspaceId,
    workspaceName: row.workspaceName,
    ownerId: row.ownerId,
    ownerEmail: row.ownerEmail,
    ownerName: row.ownerName,
    epoch: room.epoch,
    seq: room.seq,
    accessRevision: room.accessRevision,
    deleted: room.deleted,
    recycledAt: room.recycledAt,
    elementCount: room.elementCount,
    members,
    links,
    versions,
    files: room.files.map((file) => ({
      id: file.id,
      objectKey: file.objectKey,
      mimeType: file.mimeType,
      created: file.created,
    })),
  };
}

export async function adminRemoveRoomMember(
  canvasId: string,
  userId: string,
  event: H3Event,
  adminUser: User,
) {
  await roomCommand(event, canvasId, adminPrincipal(adminUser), {
    type: "adminRemoveMember",
    userId,
  });
  await projectMember(event, canvasId);
}

export async function adminClearRoomMembers(
  canvasId: string,
  event: H3Event,
  adminUser: User,
) {
  await roomCommand(event, canvasId, adminPrincipal(adminUser), {
    type: "adminClearMembers",
  });
  await projectMember(event, canvasId);
}

export async function adminRemoveRoomLink(
  canvasId: string,
  linkId: string,
  event: H3Event,
  adminUser: User,
) {
  await roomCommand(event, canvasId, adminPrincipal(adminUser), {
    type: "adminRemoveLink",
    id: linkId,
  });
}

export async function adminClearRoomLinks(
  canvasId: string,
  event: H3Event,
  adminUser: User,
) {
  await roomCommand(event, canvasId, adminPrincipal(adminUser), {
    type: "adminClearLinks",
  });
}

export async function adminRemoveRoomVersion(
  canvasId: string,
  versionId: string,
  event: H3Event,
  adminUser: User,
) {
  await roomCommand(event, canvasId, adminPrincipal(adminUser), {
    type: "adminRemoveVersion",
    id: versionId,
  });
}

export async function adminBackupRoom(
  canvasId: string,
  event: H3Event,
  adminUser: User,
): Promise<Response> {
  const backup = await roomCommand<RoomBackup>(
    event,
    canvasId,
    adminPrincipal(adminUser),
    { type: "adminBackup" },
  );
  const key = getQuery(event).object;

  if (key !== undefined) {
    if (
      typeof key !== "string" ||
      !referencedRoomObjects(backup.state).has(key)
    )
      return fail(403, "INVALID_BACKUP_OBJECT", "对象不属于此画布备份");
    const object = await blob.get(key);

    if (!object)
      return fail(
        503,
        "BACKUP_OBJECT_MISSING",
        "备份对象缺失，请重试或检查存储",
      );

    return new Response(await object.text(), {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  }

  return json(backup);
}

function clientPrefix(clientId: string) {
  return clientId.length > 12 ? `${clientId.slice(0, 12)}…` : clientId;
}

function sessionRecord(
  row: SessionJoinedRow,
  now: number,
): AdminCanvasSessionRecord {
  return {
    canvasId: row.session.canvasId,
    canvasName: row.canvasName,
    workspaceId: row.workspaceId,
    ownerId: row.ownerId,
    ownerEmail: row.ownerEmail,
    ownerName: row.ownerName,
    clientId: row.session.clientId,
    clientPrefix: clientPrefix(row.session.clientId),
    expiresAt: row.session.expiresAt,
    expired: row.session.expiresAt <= now,
  };
}

export async function listAdminCanvasSessions(
  params: PageParams & { canvasId?: string; status?: string },
  now = Date.now(),
): Promise<AdminPage<AdminCanvasSessionRecord>> {
  const filters: (SQL | undefined)[] = [
    params.search
      ? searchCondition(params.search, [
          tables.canvases.name,
          tables.users.email,
          tables.users.name,
        ])
      : undefined,
    params.canvasId
      ? eq(tables.canvasSessions.canvasId, params.canvasId)
      : undefined,
    params.status === "active"
      ? gt(tables.canvasSessions.expiresAt, now)
      : params.status === "expired"
        ? lte(tables.canvasSessions.expiresAt, now)
        : undefined,
  ];
  const where = and(...filters);
  const [rows, totals] = await db.batch([
    db
      .select(sessionSelection)
      .from(tables.canvasSessions)
      .innerJoin(
        tables.canvases,
        eq(tables.canvases.id, tables.canvasSessions.canvasId),
      )
      .innerJoin(
        tables.workspaces,
        eq(tables.workspaces.id, tables.canvases.workspaceId),
      )
      .innerJoin(tables.users, eq(tables.users.id, tables.workspaces.userId))
      .where(where)
      .orderBy(
        desc(tables.canvasSessions.expiresAt),
        asc(tables.canvasSessions.canvasId),
        asc(tables.canvasSessions.clientId),
      )
      .limit(params.pageSize)
      .offset(params.offset),
    db
      .select({ total: count() })
      .from(tables.canvasSessions)
      .innerJoin(
        tables.canvases,
        eq(tables.canvases.id, tables.canvasSessions.canvasId),
      )
      .innerJoin(
        tables.workspaces,
        eq(tables.workspaces.id, tables.canvases.workspaceId),
      )
      .innerJoin(tables.users, eq(tables.users.id, tables.workspaces.userId))
      .where(where),
  ]);

  return {
    items: rows.map((row) => sessionRecord(row, now)),
    total: totals[0]?.total ?? 0,
    page: params.page,
    pageSize: params.pageSize,
  };
}

export async function deleteAdminCanvasSessions(
  options: { canvasId?: string; clientId?: string; expiredOnly?: boolean },
  now = Date.now(),
): Promise<number> {
  const filters: (SQL | undefined)[] = [
    options.canvasId
      ? eq(tables.canvasSessions.canvasId, options.canvasId)
      : undefined,
    options.clientId
      ? eq(tables.canvasSessions.clientId, options.clientId)
      : undefined,
    options.expiredOnly ? lte(tables.canvasSessions.expiresAt, now) : undefined,
  ];
  const rows = await db
    .delete(tables.canvasSessions)
    .where(and(...filters))
    .returning({ canvasId: tables.canvasSessions.canvasId });

  return rows.length;
}

function recycleBinUnion(
  params: PageParams & { kind?: string; userId?: string },
) {
  const kind = params.kind;
  const workspaceQuery = db
    .select({
      kind: sql<AdminRecycleBinKind>`'workspace'`.as("kind"),
      id: tables.workspaces.id,
      name: tables.workspaces.name,
      userId: tables.users.id,
      ownerEmail: tables.users.email,
      ownerName: tables.users.name,
      workspaceId: tables.workspaces.id,
      workspaceName: tables.workspaces.name,
      deletedAt: tables.workspaces.deletedAt,
    })
    .from(tables.workspaces)
    .innerJoin(tables.users, eq(tables.users.id, tables.workspaces.userId))
    .where(
      and(
        isNotNull(tables.workspaces.deletedAt),
        eq(tables.workspaces.deleting, 0),
        kind !== undefined && kind !== "workspace" ? sql`0` : undefined,
        params.userId ? eq(tables.workspaces.userId, params.userId) : undefined,
        params.search
          ? searchCondition(params.search, [
              tables.workspaces.name,
              tables.users.email,
              tables.users.name,
            ])
          : undefined,
      ),
    );
  const folderQuery = db
    .select({
      kind: sql<AdminRecycleBinKind>`'folder'`.as("kind"),
      id: tables.folders.id,
      name: tables.folders.name,
      userId: tables.users.id,
      ownerEmail: tables.users.email,
      ownerName: tables.users.name,
      workspaceId: tables.folders.workspaceId,
      workspaceName: tables.workspaces.name,
      deletedAt: tables.folders.deletedAt,
    })
    .from(tables.folders)
    .innerJoin(
      tables.workspaces,
      eq(tables.workspaces.id, tables.folders.workspaceId),
    )
    .innerJoin(tables.users, eq(tables.users.id, tables.workspaces.userId))
    .where(
      and(
        isNotNull(tables.folders.deletedAt),
        isNotNull(tables.folders.deleteBatchId),
        eq(tables.folders.purging, 0),
        isNull(tables.workspaces.deletedAt),
        eq(tables.workspaces.deleting, 0),
        sql`NOT EXISTS (SELECT 1 FROM folders parent WHERE parent.id = ${tables.folders.parentId}
          AND parent.delete_batch_id = ${tables.folders.deleteBatchId})`,
        kind !== undefined && kind !== "folder" ? sql`0` : undefined,
        params.userId ? eq(tables.workspaces.userId, params.userId) : undefined,
        params.search
          ? searchCondition(params.search, [
              tables.folders.name,
              tables.workspaces.name,
              tables.users.email,
              tables.users.name,
            ])
          : undefined,
      ),
    );
  const canvasQuery = db
    .select({
      kind: sql<AdminRecycleBinKind>`'canvas'`.as("kind"),
      id: tables.canvases.id,
      name: tables.canvases.name,
      userId: tables.users.id,
      ownerEmail: tables.users.email,
      ownerName: tables.users.name,
      workspaceId: tables.canvases.workspaceId,
      workspaceName: tables.workspaces.name,
      deletedAt: tables.canvases.deletedAt,
    })
    .from(tables.canvases)
    .innerJoin(
      tables.workspaces,
      eq(tables.workspaces.id, tables.canvases.workspaceId),
    )
    .innerJoin(tables.users, eq(tables.users.id, tables.workspaces.userId))
    .where(
      and(
        isNotNull(tables.canvases.deletedAt),
        isNull(tables.canvases.deleteBatchId),
        eq(tables.canvases.purging, 0),
        isNull(tables.workspaces.deletedAt),
        eq(tables.workspaces.deleting, 0),
        kind !== undefined && kind !== "canvas" ? sql`0` : undefined,
        params.userId ? eq(tables.workspaces.userId, params.userId) : undefined,
        params.search
          ? searchCondition(params.search, [
              tables.canvases.name,
              tables.workspaces.name,
              tables.users.email,
              tables.users.name,
            ])
          : undefined,
      ),
    );

  return workspaceQuery.unionAll(folderQuery).unionAll(canvasQuery);
}

export async function listAdminRecycleBin(
  params: PageParams & { kind?: string; userId?: string },
  now = Date.now(),
): Promise<AdminPage<AdminRecycleBinItem>> {
  const items = recycleBinUnion(params).as("admin_recycle_bin");
  const [rows, totals] = await db.batch([
    db
      .select()
      .from(items)
      .orderBy(desc(items.deletedAt), asc(items.id))
      .limit(params.pageSize)
      .offset(params.offset),
    db.select({ total: count() }).from(items),
  ]);

  return {
    items: rows.flatMap((row) => {
      if (!row.deletedAt) return [];
      const expiresAt = recycleExpiry(row.deletedAt);

      return [
        {
          kind: row.kind,
          id: row.id,
          name: row.name,
          userId: row.userId,
          ownerEmail: row.ownerEmail,
          ownerName: row.ownerName,
          workspaceId: row.workspaceId,
          workspaceName: row.workspaceName,
          deletedAt: row.deletedAt,
          expiresAt,
          expired: Date.parse(expiresAt) <= now,
        },
      ];
    }),
    total: totals[0]?.total ?? 0,
    page: params.page,
    pageSize: params.pageSize,
  };
}

export async function batchAdminRecycleBin(
  action: "restore" | "purge",
  items: { kind: AdminRecycleBinKind; id: string }[],
  namespace?: RoomNamespace,
): Promise<AdminRecycleBinBatchResult> {
  const failed: AdminRecycleBinBatchResult["failed"] = [];
  let succeeded = 0;

  for (const item of items) {
    try {
      if (action === "restore") {
        const restored =
          item.kind === "workspace"
            ? await adminRestoreWorkspace(item.id, namespace)
            : item.kind === "folder"
              ? await adminRestoreFolder(item.id, namespace)
              : await adminRestoreCanvas(item.id, namespace);

        if (!restored) {
          failed.push({
            kind: item.kind,
            id: item.id,
            code: "NOT_FOUND",
            message: "回收项目不存在或当前状态不可恢复",
          });
          continue;
        }
      } else {
        const purged =
          item.kind === "workspace"
            ? await adminPurgeWorkspace(item.id, namespace)
            : item.kind === "folder"
              ? await adminPurgeFolder(item.id, namespace)
              : await adminPurgeCanvas(item.id, namespace);

        if (!purged) {
          failed.push({
            kind: item.kind,
            id: item.id,
            code: "NOT_FOUND",
            message: "回收项目不存在或当前状态不可清理",
          });
          continue;
        }
      }

      succeeded += 1;
    } catch (error) {
      if (error instanceof ApiError) {
        failed.push({
          kind: item.kind,
          id: item.id,
          code: error.code,
          message: error.message,
        });
      } else {
        console.error(
          "批量回收站操作失败",
          item.kind,
          item.id,
          error instanceof Error ? error.message : "unknown",
        );
        failed.push({
          kind: item.kind,
          id: item.id,
          code: "INTERNAL_ERROR",
          message: "操作失败，请稍后重试",
        });
      }
    }
  }

  return { action, succeeded, failed };
}
