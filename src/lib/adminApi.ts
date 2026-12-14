import type {
  AdminCanvasDetail,
  AdminCanvasPreview,
  AdminCanvasSessionRecord,
  AdminCanvasSummary,
  AdminCleanupReport,
  AdminCopyCanvasResult,
  AdminFolderSummary,
  AdminLibraryRecord,
  AdminOverview,
  AdminPage,
  AdminRateLimitRecord,
  AdminRecycleBinItem,
  AdminResourceStatus,
  AdminRoomDetail,
  AdminRoomSummary,
  AdminSessionRecord,
  AdminUserDetail,
  AdminUserSummary,
  AdminWorkspaceDetail,
  AdminWorkspaceSummary,
} from "#shared/admin";
import type { OidcProviderRecord, OidcProviderType } from "#shared/oidc";
import { api } from "~/lib/api";

export interface AdminPageParams {
  page?: number;
  pageSize?: number;
  q?: string;
}

export interface AdminUserListParams extends AdminPageParams {
  role?: "admin" | "user" | "";
  provider?: "local" | "oidc" | "";
}

export interface AdminSessionListParams extends AdminPageParams {
  userId?: string;
  status?: "active" | "expired" | "";
}

export interface AdminRateLimitListParams extends AdminPageParams {
  status?: "active" | "expired" | "";
}

export interface AdminWorkspaceListParams extends AdminPageParams {
  userId?: string;
  status?: AdminResourceStatus | "";
}

export interface AdminFolderListParams extends AdminPageParams {
  workspaceId?: string;
  userId?: string;
  status?: AdminResourceStatus | "";
}

export interface AdminCanvasListParams extends AdminPageParams {
  workspaceId?: string;
  userId?: string;
  syncMode?: AdminCanvasSummary["syncMode"] | "";
  status?: AdminResourceStatus | "";
}

export interface AdminRoomListParams extends AdminPageParams {
  ownerId?: string;
  status?: "active" | "recycled" | "deleted" | "";
}

export interface AdminCanvasSessionListParams extends AdminPageParams {
  canvasId?: string;
  status?: "active" | "expired" | "";
}

export interface AdminRecycleBinListParams extends AdminPageParams {
  kind?: AdminRecycleBinItem["kind"] | "";
  userId?: string;
}

export interface AdminUserPatch {
  name?: string;
  email?: string;
}

export interface AdminSessionBatchPayload {
  tokenHashes?: string[];
  expiredOnly?: boolean;
}

export interface AdminRateLimitRemovePayload {
  key?: string;
  expiredOnly?: boolean;
  all?: boolean;
}

export interface AdminOidcProviderInput {
  id: string;
  type: OidcProviderType;
  name: string;
  issuer: string;
  clientId: string;
  clientSecret: string;
  scopes: string;
  enabled: boolean;
  autoRegister: boolean;
}

export interface AdminCanvasCopyInput {
  workspaceId: string;
  name?: string;
}

export interface AdminCanvasSessionRemovePayload {
  canvasId?: string;
  clientId?: string;
  expiredOnly?: boolean;
}

export interface AdminRecycleBinBatchItem {
  kind: AdminRecycleBinItem["kind"];
  id: string;
}

export interface AdminRecycleBinBatchResult {
  action: "restore" | "purge";
  succeeded: number;
  failed: {
    kind: AdminRecycleBinItem["kind"];
    id: string;
    code: string;
    message: string;
  }[];
}

const segment = encodeURIComponent;

function toQuery(params: object): string {
  const query = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (
      typeof value !== "string" &&
      typeof value !== "number" &&
      typeof value !== "boolean"
    )
      continue;
    if (value === "") continue;
    query.set(key, String(value));
  }

  const text = query.toString();

  return text ? `?${text}` : "";
}

function json(method: string, payload: unknown): RequestInit {
  return { method, body: JSON.stringify(payload) };
}

export const adminApi = {
  async overview(): Promise<AdminOverview> {
    return (await api<{ overview: AdminOverview }>("/api/admin/overview"))
      .overview;
  },
  settings: {
    async get(): Promise<boolean> {
      return (
        await api<{ registrationEnabled: boolean }>("/api/admin/settings")
      ).registrationEnabled;
    },
    async setRegistration(enabled: boolean): Promise<boolean> {
      return (
        await api<{ registrationEnabled: boolean }>(
          "/api/admin/settings",
          json("PATCH", { registrationEnabled: enabled }),
        )
      ).registrationEnabled;
    },
  },
  oidcProviders: {
    async list(): Promise<OidcProviderRecord[]> {
      return (
        await api<{ providers: OidcProviderRecord[] }>(
          "/api/admin/oidc-providers",
        )
      ).providers;
    },
    async create(input: AdminOidcProviderInput): Promise<OidcProviderRecord> {
      return (
        await api<{ provider: OidcProviderRecord }>(
          "/api/admin/oidc-providers",
          json("POST", input),
        )
      ).provider;
    },
    async update(
      id: string,
      input: Partial<AdminOidcProviderInput>,
    ): Promise<OidcProviderRecord> {
      return (
        await api<{ provider: OidcProviderRecord }>(
          `/api/admin/oidc-providers/${segment(id)}`,
          json("PATCH", input),
        )
      ).provider;
    },
    async remove(id: string): Promise<void> {
      await api(`/api/admin/oidc-providers/${segment(id)}`, {
        method: "DELETE",
        body: "{}",
      });
    },
    async uploadIcon(id: string, dataUrl: string): Promise<OidcProviderRecord> {
      return (
        await api<{ provider: OidcProviderRecord }>(
          `/api/admin/oidc-providers/${segment(id)}/icon`,
          json("PUT", { dataUrl }),
        )
      ).provider;
    },
  },
  users: {
    async list(
      params: AdminUserListParams = {},
    ): Promise<AdminPage<AdminUserSummary>> {
      return api<AdminPage<AdminUserSummary>>(
        `/api/admin/users${toQuery(params)}`,
      );
    },
    async get(id: string): Promise<AdminUserDetail> {
      return (
        await api<{ user: AdminUserDetail }>(`/api/admin/users/${segment(id)}`)
      ).user;
    },
    async update(id: string, patch: AdminUserPatch): Promise<AdminUserSummary> {
      return (
        await api<{ user: AdminUserSummary }>(
          `/api/admin/users/${segment(id)}`,
          json("PATCH", patch),
        )
      ).user;
    },
    async resetPassword(id: string, password: string): Promise<void> {
      await api(
        `/api/admin/users/${segment(id)}/password`,
        json("PUT", { password }),
      );
    },
    async revokeSessions(id: string): Promise<number> {
      return (
        await api<{ revoked: number }>(
          `/api/admin/users/${segment(id)}/sessions`,
          { method: "DELETE" },
        )
      ).revoked;
    },
    async remove(id: string): Promise<void> {
      await api(
        `/api/admin/users/${segment(id)}`,
        json("DELETE", { confirm: true }),
      );
    },
  },
  sessions: {
    async list(
      params: AdminSessionListParams = {},
    ): Promise<AdminPage<AdminSessionRecord>> {
      return api<AdminPage<AdminSessionRecord>>(
        `/api/admin/sessions${toQuery(params)}`,
      );
    },
    async revoke(tokenHash: string): Promise<void> {
      await api(`/api/admin/sessions/${segment(tokenHash)}`, {
        method: "DELETE",
      });
    },
    async batchDelete(payload: AdminSessionBatchPayload): Promise<number> {
      return (
        await api<{ deleted: number }>(
          "/api/admin/sessions",
          json("DELETE", payload),
        )
      ).deleted;
    },
  },
  rateLimits: {
    async list(
      params: AdminRateLimitListParams = {},
    ): Promise<AdminPage<AdminRateLimitRecord>> {
      return api<AdminPage<AdminRateLimitRecord>>(
        `/api/admin/rate-limits${toQuery(params)}`,
      );
    },
    async remove(payload: AdminRateLimitRemovePayload): Promise<number> {
      return (
        await api<{ deleted: number }>(
          "/api/admin/rate-limits",
          json("DELETE", payload),
        )
      ).deleted;
    },
  },
  workspaces: {
    async list(
      params: AdminWorkspaceListParams = {},
    ): Promise<AdminPage<AdminWorkspaceSummary>> {
      return api<AdminPage<AdminWorkspaceSummary>>(
        `/api/admin/workspaces${toQuery(params)}`,
      );
    },
    async get(id: string): Promise<AdminWorkspaceDetail> {
      return (
        await api<{ workspace: AdminWorkspaceDetail }>(
          `/api/admin/workspaces/${segment(id)}`,
        )
      ).workspace;
    },
    async rename(id: string, name: string): Promise<AdminWorkspaceSummary> {
      return (
        await api<{ workspace: AdminWorkspaceSummary }>(
          `/api/admin/workspaces/${segment(id)}`,
          json("PATCH", { name }),
        )
      ).workspace;
    },
    async recycle(id: string): Promise<AdminWorkspaceSummary> {
      return (
        await api<{ workspace: AdminWorkspaceSummary }>(
          `/api/admin/workspaces/${segment(id)}/recycle`,
          json("POST", {}),
        )
      ).workspace;
    },
    async restore(id: string): Promise<AdminWorkspaceSummary> {
      return (
        await api<{ workspace: AdminWorkspaceSummary }>(
          `/api/admin/workspaces/${segment(id)}/restore`,
          json("POST", {}),
        )
      ).workspace;
    },
    async purge(id: string): Promise<void> {
      await api(
        `/api/admin/workspaces/${segment(id)}`,
        json("DELETE", { confirm: true }),
      );
    },
  },
  folders: {
    async list(
      params: AdminFolderListParams = {},
    ): Promise<AdminPage<AdminFolderSummary>> {
      return api<AdminPage<AdminFolderSummary>>(
        `/api/admin/folders${toQuery(params)}`,
      );
    },
    async rename(id: string, name: string): Promise<AdminFolderSummary> {
      return (
        await api<{ folder: AdminFolderSummary }>(
          `/api/admin/folders/${segment(id)}`,
          json("PATCH", { name }),
        )
      ).folder;
    },
    async recycle(id: string): Promise<AdminFolderSummary> {
      return (
        await api<{ folder: AdminFolderSummary }>(
          `/api/admin/folders/${segment(id)}/recycle`,
          json("POST", {}),
        )
      ).folder;
    },
    async restore(id: string): Promise<AdminFolderSummary> {
      return (
        await api<{ folder: AdminFolderSummary }>(
          `/api/admin/folders/${segment(id)}/restore`,
          json("POST", {}),
        )
      ).folder;
    },
    async purge(id: string): Promise<void> {
      await api(
        `/api/admin/folders/${segment(id)}`,
        json("DELETE", { confirm: true }),
      );
    },
  },
  canvases: {
    async list(
      params: AdminCanvasListParams = {},
    ): Promise<AdminPage<AdminCanvasSummary>> {
      return api<AdminPage<AdminCanvasSummary>>(
        `/api/admin/canvases${toQuery(params)}`,
      );
    },
    async get(id: string): Promise<AdminCanvasDetail> {
      return (
        await api<{ canvas: AdminCanvasDetail }>(
          `/api/admin/canvases/${segment(id)}`,
        )
      ).canvas;
    },
    async rename(id: string, name: string): Promise<AdminCanvasSummary> {
      return (
        await api<{ canvas: AdminCanvasSummary }>(
          `/api/admin/canvases/${segment(id)}`,
          json("PATCH", { name }),
        )
      ).canvas;
    },
    async recycle(id: string): Promise<AdminCanvasSummary> {
      return (
        await api<{ canvas: AdminCanvasSummary }>(
          `/api/admin/canvases/${segment(id)}/recycle`,
          json("POST", {}),
        )
      ).canvas;
    },
    async restore(id: string): Promise<AdminCanvasSummary> {
      return (
        await api<{ canvas: AdminCanvasSummary }>(
          `/api/admin/canvases/${segment(id)}/restore`,
          json("POST", {}),
        )
      ).canvas;
    },
    async purge(id: string): Promise<void> {
      await api(
        `/api/admin/canvases/${segment(id)}`,
        json("DELETE", { confirm: true }),
      );
    },
    async preview(id: string): Promise<AdminCanvasPreview> {
      return api<AdminCanvasPreview>(
        `/api/admin/canvases/${segment(id)}/preview`,
      );
    },
    async copy(
      id: string,
      input: AdminCanvasCopyInput,
    ): Promise<AdminCopyCanvasResult> {
      return api<AdminCopyCanvasResult>(
        `/api/admin/canvases/${segment(id)}/copy`,
        json("POST", input),
      );
    },
  },
  libraries: {
    async list(
      params: AdminPageParams = {},
    ): Promise<AdminPage<AdminLibraryRecord>> {
      return api<AdminPage<AdminLibraryRecord>>(
        `/api/admin/libraries${toQuery(params)}`,
      );
    },
    async reset(userId: string): Promise<AdminLibraryRecord> {
      return (
        await api<{ library: AdminLibraryRecord }>(
          `/api/admin/libraries/${segment(userId)}`,
          json("DELETE", { confirm: true }),
        )
      ).library;
    },
  },
  rooms: {
    async list(
      params: AdminRoomListParams = {},
    ): Promise<AdminPage<AdminRoomSummary>> {
      return api<AdminPage<AdminRoomSummary>>(
        `/api/admin/rooms${toQuery(params)}`,
      );
    },
    async get(id: string): Promise<AdminRoomDetail> {
      return (
        await api<{ room: AdminRoomDetail }>(`/api/admin/rooms/${segment(id)}`)
      ).room;
    },
    async removeMember(id: string, userId: string): Promise<void> {
      await api(`/api/admin/rooms/${segment(id)}/members/${segment(userId)}`, {
        method: "DELETE",
      });
    },
    async clearMembers(id: string): Promise<void> {
      await api(`/api/admin/rooms/${segment(id)}/members`, {
        method: "DELETE",
      });
    },
    async removeLink(id: string, linkId: string): Promise<void> {
      await api(`/api/admin/rooms/${segment(id)}/links/${segment(linkId)}`, {
        method: "DELETE",
      });
    },
    async clearLinks(id: string): Promise<void> {
      await api(`/api/admin/rooms/${segment(id)}/links`, {
        method: "DELETE",
      });
    },
    async removeVersion(id: string, versionId: string): Promise<void> {
      await api(
        `/api/admin/rooms/${segment(id)}/versions/${segment(versionId)}`,
        { method: "DELETE" },
      );
    },
    async backup(id: string): Promise<unknown> {
      return api<unknown>(`/api/admin/rooms/${segment(id)}/backup`);
    },
  },
  canvasSessions: {
    async list(
      params: AdminCanvasSessionListParams = {},
    ): Promise<AdminPage<AdminCanvasSessionRecord>> {
      return api<AdminPage<AdminCanvasSessionRecord>>(
        `/api/admin/canvas-sessions${toQuery(params)}`,
      );
    },
    async remove(payload: AdminCanvasSessionRemovePayload): Promise<number> {
      return (
        await api<{ deleted: number }>(
          "/api/admin/canvas-sessions",
          json("DELETE", payload),
        )
      ).deleted;
    },
  },
  recycleBin: {
    async list(
      params: AdminRecycleBinListParams = {},
    ): Promise<AdminPage<AdminRecycleBinItem>> {
      return api<AdminPage<AdminRecycleBinItem>>(
        `/api/admin/recycle-bin${toQuery(params)}`,
      );
    },
    async batch(
      action: "restore" | "purge",
      items: AdminRecycleBinBatchItem[],
    ): Promise<AdminRecycleBinBatchResult> {
      return api<AdminRecycleBinBatchResult>(
        "/api/admin/recycle-bin/batch",
        json("POST", { action, items }),
      );
    },
  },
  maintenance: {
    async cleanup(): Promise<AdminCleanupReport> {
      return (
        await api<{ report: AdminCleanupReport }>(
          "/api/admin/maintenance/cleanup",
          json("POST", {}),
        )
      ).report;
    },
  },
};
