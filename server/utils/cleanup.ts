import { db } from "@nuxthub/db";
import { blob } from "@nuxthub/blob";
import { lte } from "drizzle-orm";
import type { RoomNamespace } from "#server/collaboration/transport";
import { collectNodeRoomOrphans } from "#server/collaboration/node-cleanup";
import * as tables from "#server/db/schema";
import { referencedObjects } from "#server/db/snapshots";
import type { AdminCleanupReport } from "#shared/admin";
import {
  collectRecycleBin,
  collectRecycleBinWithReport,
} from "#server/utils/recycle-bin";
import { deleteSnapshots } from "#server/utils/snapshots";

/** Never collect fresh objects: a write may not have reached its metadata CAS yet. */
export async function collectOrphansWithCount(
  now = Date.now(),
  grace = 24 * 60 * 60 * 1000,
) {
  let cursor: string | undefined;
  let deleted = 0;

  do {
    const page = await blob.list({ cursor, limit: 100 });
    const candidates = page.blobs.filter((object) => {
      const modified = new Date(object.uploadedAt).getTime();

      return (
        !object.pathname.startsWith("collaboration/") &&
        Number.isFinite(modified) &&
        modified < now - grace &&
        (object.pathname.endsWith(".json") || object.pathname.endsWith(".tmp"))
      );
    });

    // The filesystem SDK lists all files at once; bound SQL parameters and deletes.
    for (let offset = 0; offset < candidates.length; offset += 100) {
      const keys = candidates
        .slice(offset, offset + 100)
        .map((object) => object.pathname);
      const referenced = await referencedObjects(keys);
      const abandoned = keys.filter((key) => !referenced.has(key));

      if (abandoned.length) {
        await deleteSnapshots(abandoned);
        deleted += abandoned.length;
      }
    }

    cursor = page.hasMore ? page.cursor : undefined;
    if (page.hasMore && !cursor) throw new Error("Missing blob listing cursor");
  } while (cursor);

  return deleted;
}

/** Existing callers only need completion; the count is available separately. */
export async function collectOrphans(
  now = Date.now(),
  grace = 24 * 60 * 60 * 1000,
) {
  await collectOrphansWithCount(now, grace);
}

/** Failures in one storage authority must not suppress the other collector. */
export async function collectStorageGarbage(
  namespace?: RoomNamespace,
  now = Date.now(),
) {
  const results = await Promise.allSettled([
    collectRecycleBin(namespace, now),
    collectOrphans(now),
  ]);
  const errors = results.flatMap((result) =>
    result.status === "rejected" ? [result.reason] : [],
  );

  if (errors.length)
    throw new AggregateError(errors, "部分存储清理失败，将在下次维护重试");
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

async function attempt<T>(
  warnings: string[],
  label: string,
  action: () => Promise<T>,
  fallback: T,
) {
  try {
    return await action();
  } catch (error) {
    warnings.push(`${label}：${errorMessage(error)}`);

    return fallback;
  }
}

/** Manual maintenance keeps going after one failing step and reports what it did. */
export async function runAdminCleanup(
  namespace?: RoomNamespace,
  now = Date.now(),
): Promise<AdminCleanupReport> {
  const warnings: string[] = [];
  const expiredSessions = await attempt(
    warnings,
    "清理过期会话失败",
    async () => {
      const deleted = await db
        .delete(tables.sessions)
        .where(lte(tables.sessions.expiresAt, now))
        .returning({ tokenHash: tables.sessions.tokenHash });

      return deleted.length;
    },
    0,
  );
  const expiredRateLimits = await attempt(
    warnings,
    "清理过期限流记录失败",
    async () => {
      const deleted = await db
        .delete(tables.rateLimits)
        .where(lte(tables.rateLimits.expiresAt, now))
        .returning({ key: tables.rateLimits.key });

      return deleted.length;
    },
    0,
  );
  const expiredCanvasSessions = await attempt(
    warnings,
    "清理过期画布会话失败",
    async () => {
      const deleted = await db
        .delete(tables.canvasSessions)
        .where(lte(tables.canvasSessions.expiresAt, now))
        .returning({ clientId: tables.canvasSessions.clientId });

      return deleted.length;
    },
    0,
  );
  let purgedRecycleEntries = 0;

  try {
    const report = await collectRecycleBinWithReport(namespace, now);

    purgedRecycleEntries = report.purged;
    for (const error of report.errors)
      warnings.push(`清理回收站失败：${errorMessage(error)}`);
  } catch (error) {
    warnings.push(`清理回收站失败：${errorMessage(error)}`);
  }

  const orphanSnapshotsDeleted = await attempt(
    warnings,
    "清理孤立快照失败",
    () => collectOrphansWithCount(now),
    0,
  );
  let roomOrphansDeleted = 0;

  if (!namespace)
    roomOrphansDeleted = await attempt(
      warnings,
      "清理协作房间孤立对象失败",
      () => collectNodeRoomOrphans(now),
      0,
    );

  return {
    ranAt: new Date(now).toISOString(),
    expiredSessions,
    expiredRateLimits,
    expiredCanvasSessions,
    purgedRecycleEntries,
    orphanSnapshotsDeleted,
    roomOrphansDeleted,
    warnings,
  };
}
