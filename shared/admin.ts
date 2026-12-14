export interface AdminPage<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AdminOverview {
  users: number;
  activeSessions: number;
  rateLimits: number;
  oidcProviders: number;
  enabledOidcProviders: number;
  registrationEnabled: boolean;
  workspaces: number;
  recycledWorkspaces: number;
  folders: number;
  recycledFolders: number;
  canvases: number;
  recycledCanvases: number;
  collaborativeRooms: number;
  libraries: number;
  activeCanvasSessions: number;
  recycleBinTotal: number;
}

export interface AdminUserSummary {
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

export interface AdminUserDetail extends AdminUserSummary {
  workspaces: AdminWorkspaceSummary[];
  recentCanvases: AdminCanvasSummary[];
  sessions: AdminSessionRecord[];
  library: AdminLibraryRecord | null;
}

export interface AdminSessionRecord {
  tokenHash: string;
  tokenPrefix: string;
  userId: string;
  userEmail: string;
  userName: string;
  userRole: "admin" | "user";
  expiresAt: number;
  expired: boolean;
}

export interface AdminRateLimitRecord {
  key: string;
  count: number;
  expiresAt: number;
  expired: boolean;
}

export type AdminResourceStatus = "active" | "recycled" | "purging";

export interface AdminWorkspaceSummary {
  id: string;
  name: string;
  userId: string;
  ownerEmail: string;
  ownerName: string;
  catalogRevision: number;
  folderCount: number;
  canvasCount: number;
  status: AdminResourceStatus;
  deleting: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminWorkspaceDetail extends AdminWorkspaceSummary {
  folders: AdminFolderSummary[];
  canvases: AdminCanvasSummary[];
}

export interface AdminFolderSummary {
  id: string;
  name: string;
  workspaceId: string;
  workspaceName: string;
  userId: string;
  ownerEmail: string;
  ownerName: string;
  parentId: string | null;
  position: number;
  status: AdminResourceStatus;
  deletedAt: string | null;
  deleteBatchId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminCanvasSummary {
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
  status: AdminResourceStatus;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminCanvasDetail extends AdminCanvasSummary {
  migrationEpoch: string | null;
  recycleRevision: number;
  recyclePending: boolean;
  hasRoom: boolean;
  roomSummary: {
    epoch: string;
    seq: number;
    memberCount: number;
    linkCount: number;
    versionCount: number;
    fileCount: number;
    deleted: boolean;
    recycledAt: string | null;
  } | null;
}

export interface AdminCanvasPreview {
  canvas: {
    id: string;
    name: string;
    workspaceId: string;
    workspaceName: string;
    userId: string;
    ownerName: string;
    ownerEmail: string;
    syncMode: "legacy" | "preparing" | "collaborative";
    status: AdminResourceStatus;
    updatedAt: string;
  };
  scene: {
    elements: unknown[];
    appState: Record<string, unknown>;
    files: Record<string, unknown>;
  };
}

export interface AdminCopyCanvasResult {
  canvas: {
    id: string;
    workspaceId: string;
    name: string;
    revision: number;
    createdAt: string;
    updatedAt: string;
  };
}

export interface AdminLibraryRecord {
  userId: string;
  userEmail: string;
  userName: string;
  revision: number;
  objectKey: string | null;
  updatedAt: string;
}

export interface AdminRoomSummary {
  canvasId: string;
  name: string;
  workspaceId: string;
  workspaceName: string;
  ownerId: string;
  ownerEmail: string;
  ownerName: string;
  syncMode: "preparing" | "collaborative";
  epoch: string | null;
  seq: number | null;
  memberCount: number | null;
  linkCount: number | null;
  versionCount: number | null;
  fileCount: number | null;
  roomStatus: "active" | "recycled" | "deleted" | "unavailable";
  updatedAt: string;
}

export interface AdminRoomMember {
  id: string;
  userId: string;
  name: string;
  role: "editor" | "viewer";
  viewMode: "live" | "fixed" | "latest";
  snapshotId?: string;
}

export interface AdminRoomLink {
  id: string;
  role: "editor" | "viewer";
  viewMode: "live" | "fixed" | "latest";
  snapshotId?: string;
  requireLogin: boolean;
  expiresAt: number | null;
}

export interface AdminRoomVersion {
  id: string;
  label: string;
  name: string;
  epoch: string;
  seq: number;
  createdAt: string;
  createdBy: string;
  sceneKey: string;
  fileCount: number;
}

export interface AdminRoomFile {
  id: string;
  objectKey: string;
  mimeType: string;
  created: number;
}

export interface AdminRoomDetail {
  canvasId: string;
  name: string;
  workspaceId: string;
  workspaceName: string;
  ownerId: string;
  ownerEmail: string;
  ownerName: string;
  epoch: string;
  seq: number;
  accessRevision: number;
  deleted: boolean;
  recycledAt: string | null;
  elementCount: number;
  members: AdminRoomMember[];
  links: AdminRoomLink[];
  versions: AdminRoomVersion[];
  files: AdminRoomFile[];
}

export interface AdminCanvasSessionRecord {
  canvasId: string;
  canvasName: string;
  workspaceId: string;
  ownerId: string;
  ownerEmail: string;
  ownerName: string;
  clientId: string;
  clientPrefix: string;
  expiresAt: number;
  expired: boolean;
}

export interface AdminRecycleBinItem {
  kind: "workspace" | "folder" | "canvas";
  id: string;
  name: string;
  userId: string;
  ownerEmail: string;
  ownerName: string;
  workspaceId: string;
  workspaceName: string;
  deletedAt: string;
  expiresAt: string;
  expired: boolean;
}

export interface AdminCleanupReport {
  ranAt: string;
  expiredSessions: number;
  expiredRateLimits: number;
  expiredCanvasSessions: number;
  purgedRecycleEntries: number;
  orphanSnapshotsDeleted: number;
  roomOrphansDeleted: number;
  warnings: string[];
}
