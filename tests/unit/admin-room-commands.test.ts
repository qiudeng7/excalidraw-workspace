// 保护协作房间管理命令（admin*）的权限门禁、只读不写、成员/链接/版本管理与生命周期同步。
// 直接测试 shared/collaboration/room.ts 纯状态机；不涉及 SQLite、Durable Object 或网络传输。
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRoom } from "../../shared/collaboration/state";
import { execute, type Command } from "../../shared/collaboration/room";
import { CollaborationError } from "../../shared/collaboration/merge";
import type { Principal, RoomState } from "../../shared/collaboration/types";

const owner: Principal = { userId: "owner-1", name: "所有者" };
const member: Principal = { userId: "member-1", name: "成员甲" };
const admin: Principal = { userId: "admin-1", name: "管理员", admin: true };

function makeRoom(): RoomState {
  const room = createRoom("canvas-1", "owner-1", "架构图", "epoch-1", {
    elements: [
      {
        id: "rect-1",
        type: "rectangle",
        version: 1,
        versionNonce: 10,
        isDeleted: false,
      },
    ],
    appState: { viewBackgroundColor: "#ffffff" },
    files: {
      "file-1": {
        id: "file-1",
        objectKey: "collaboration/canvas-1/file-1",
        mimeType: "image/png",
        created: 1_700_000_000_000,
      },
    },
  });

  execute(
    room,
    owner,
    {
      type: "member",
      member: {
        id: "mem-1",
        userId: "member-1",
        name: "成员甲",
        role: "editor",
        viewMode: "live",
      },
    },
    1_700_000_001_000,
  );
  execute(
    room,
    owner,
    {
      type: "link",
      link: {
        id: "link-1",
        role: "viewer",
        viewMode: "latest",
        requireLogin: false,
        expiresAt: null,
        secretHash: "hash-1",
      },
    },
    1_700_000_002_000,
  );
  execute(
    room,
    owner,
    {
      type: "publish",
      id: "ver-1",
      label: "v1",
      snapshot: {
        sceneKey: "collaboration/canvas-1/versions/ver-1",
        epoch: "epoch-1",
        seq: 0,
        name: "架构图",
        files: {},
      },
    },
    1_700_000_003_000,
  );

  return room;
}

test("非管理员调用任意 admin* 协作房间命令一律被 403 FORBIDDEN 拒绝", () => {
  const room = makeRoom();
  const commands: Command[] = [
    { type: "adminInspect" },
    { type: "adminView" },
    { type: "adminBackup" },
    { type: "adminRemoveMember", userId: "member-1" },
    { type: "adminClearMembers" },
    { type: "adminRemoveLink", id: room.links[0]!.id },
    { type: "adminClearLinks" },
    { type: "adminRemoveVersion", id: "ver-1" },
    { type: "adminRename", name: "篡改" },
    {
      type: "adminRecycle",
      deletedAt: "2026-12-14T00:00:00.000Z",
      revision: 1,
      epoch: "epoch-2",
    },
    { type: "adminDelete" },
  ];

  for (const principal of [owner, member, { name: "访客" }]) {
    for (const command of commands) {
      assert.throws(
        () => execute(room, principal, command, 1_700_000_010_000),
        (error) =>
          error instanceof CollaborationError &&
          error.status === 403 &&
          error.code === "FORBIDDEN",
      );
    }
  }
});

test("管理员只读检查、预览与备份不修改源房间状态，管理命令可修改并更新 accessRevision", () => {
  const room = makeRoom();
  const beforeSnapshot = JSON.stringify(room);
  const inspect = execute(
    room,
    admin,
    { type: "adminInspect" },
    1_700_000_010_000,
  ) as {
    elementCount: number;
    members: unknown[];
    links: { id: string; secretHash?: string }[];
    versions: { id: string }[];
    files: { id: string }[];
  };

  assert.equal(inspect.elementCount, 1);
  assert.equal(inspect.members.length, 1);
  assert.equal(inspect.links.length, 1);
  assert.equal(inspect.links[0]!.secretHash, undefined);
  assert.equal(inspect.versions.length, 1);
  assert.equal(inspect.files.length, 1);

  const preview = execute(
    room,
    admin,
    { type: "adminView" },
    1_700_000_010_000,
  ) as {
    access: { role: string; viewMode: string };
    scene: { elements: unknown[] };
  };

  assert.equal(preview.access.role, "viewer");
  assert.equal(preview.access.viewMode, "latest");
  assert.equal(preview.scene.elements.length, 1);

  const backup = execute(
    room,
    admin,
    { type: "adminBackup" },
    1_700_000_010_000,
  ) as { format: string; state: { id: string } };

  assert.equal(backup.format, "excalidraw-room-v1");
  assert.equal(backup.state.id, "canvas-1");
  assert.equal(JSON.stringify(room), beforeSnapshot);

  const revisionBefore = room.accessRevision;

  execute(
    room,
    admin,
    { type: "adminRename", name: "管理员重命名" },
    1_700_000_011_000,
  );
  assert.equal(room.name, "管理员重命名");
  assert.equal(room.accessRevision, revisionBefore + 1);

  execute(
    room,
    admin,
    { type: "adminRemoveMember", userId: "member-1" },
    1_700_000_012_000,
  );
  assert.equal(room.members.length, 0);

  execute(
    room,
    admin,
    { type: "adminRemoveLink", id: inspect.links[0]!.id },
    1_700_000_013_000,
  );
  assert.equal(room.links.length, 0);

  execute(
    room,
    admin,
    { type: "adminRemoveVersion", id: "ver-1" },
    1_700_000_014_000,
  );
  assert.equal(room.versions.length, 0);

  execute(room, admin, { type: "adminDelete" }, 1_700_000_015_000);
  assert.equal(room.deleted, true);
  assert.throws(
    () => execute(room, admin, { type: "adminView" }, 1_700_000_016_000),
    (error) =>
      error instanceof CollaborationError &&
      error.status === 410 &&
      error.code === "CANVAS_DELETED",
  );
});
