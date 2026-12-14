<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute } from "vue-router";
import type {
  AdminRoomDetail,
  AdminRoomLink,
  AdminRoomMember,
  AdminRoomVersion,
} from "#shared/admin";
import AdminBadge from "~/components/admin/AdminBadge.vue";
import AdminShell from "~/components/admin/AdminShell.vue";
import { formatDateTime, shortId } from "~/components/admin/format";
import { actionError } from "~/components/admin/resourceActions";
import { adminApi } from "~/lib/adminApi";
import { confirmDialog } from "~/lib/dialogs";

const route = useRoute();
const roomId = computed(() => String(route.params.id));
const room = ref<AdminRoomDetail | null>(null);
const loading = ref(true);
const busy = ref(false);
const backingUp = ref(false);
const error = ref("");
const notice = ref("");

async function load() {
  loading.value = true;
  error.value = "";
  try {
    room.value = await adminApi.rooms.get(roomId.value);
  } catch (cause) {
    error.value = actionError(cause, "无法读取协作房间详情，请重试");
  } finally {
    loading.value = false;
  }
}

async function mutate(
  action: () => Promise<void>,
  success: string,
  failure: string,
) {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  notice.value = "";
  try {
    await action();
    notice.value = success;
    await load();
  } catch (cause) {
    error.value = actionError(cause, failure);
  } finally {
    busy.value = false;
  }
}

async function removeMember(member: AdminRoomMember) {
  if (busy.value) return;
  const confirmed = await confirmDialog({
    title: "移除协作成员",
    message: `确定移除成员 ${member.name || member.userId}（${member.userId}）？`,
    confirmLabel: "移除",
    danger: true,
  });

  if (!confirmed) return;
  await mutate(
    () => adminApi.rooms.removeMember(roomId.value, member.userId),
    `已移除协作成员 ${member.name || member.userId}。`,
    "移除协作成员失败，请重试",
  );
}

async function clearMembers() {
  if (busy.value || !room.value) return;
  const confirmed = await confirmDialog({
    title: "清空协作成员",
    message: `确定移除该房间的全部 ${room.value.members.length} 个协作成员？已连接的成员会失去访问权限。`,
    confirmLabel: "清空全部",
    danger: true,
  });

  if (!confirmed) return;
  await mutate(
    () => adminApi.rooms.clearMembers(roomId.value),
    "已清空协作成员。",
    "清空协作成员失败，请重试",
  );
}

async function revokeLink(link: AdminRoomLink) {
  if (busy.value) return;
  const confirmed = await confirmDialog({
    title: "吊销分享链接",
    message: `确定吊销分享链接 ${link.id}？使用该链接的访问会立即失效。`,
    confirmLabel: "吊销",
    danger: true,
  });

  if (!confirmed) return;
  await mutate(
    () => adminApi.rooms.removeLink(roomId.value, link.id),
    "已吊销分享链接。",
    "吊销分享链接失败，请重试",
  );
}

async function clearLinks() {
  if (busy.value || !room.value) return;
  const confirmed = await confirmDialog({
    title: "吊销全部分享链接",
    message: `确定吊销该房间的全部 ${room.value.links.length} 条分享链接？使用这些链接的访问会立即失效。`,
    confirmLabel: "吊销全部",
    danger: true,
  });

  if (!confirmed) return;
  await mutate(
    () => adminApi.rooms.clearLinks(roomId.value),
    "已吊销全部分享链接。",
    "吊销分享链接失败，请重试",
  );
}

async function removeVersion(version: AdminRoomVersion) {
  if (busy.value) return;
  const confirmed = await confirmDialog({
    title: "删除固定版本",
    message: `确定删除固定版本“${version.label}”？该操作不可撤销。`,
    confirmLabel: "删除版本",
    danger: true,
  });

  if (!confirmed) return;
  await mutate(
    () => adminApi.rooms.removeVersion(roomId.value, version.id),
    `已删除固定版本“${version.label}”。`,
    "删除固定版本失败，请重试",
  );
}

async function downloadBackup() {
  if (backingUp.value || !room.value) return;
  backingUp.value = true;
  error.value = "";
  notice.value = "";
  try {
    const backup = await adminApi.rooms.backup(roomId.value);
    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const safeName =
      room.value.name.replace(/[\\/:*?"<>|]/g, "_").trim() ||
      `room-${room.value.canvasId}`;
    const link = document.createElement("a");

    link.href = url;
    link.download = `${safeName}-backup.json`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    notice.value = "已导出协作房间备份 JSON。";
  } catch (cause) {
    error.value = actionError(cause, "导出协作房间备份失败，请重试");
  } finally {
    backingUp.value = false;
  }
}

const ready = ref(false);

function onReady() {
  ready.value = true;
  void load();
}

watch(roomId, () => {
  if (ready.value) void load();
});
</script>

<template>
  <AdminShell :title="room?.name || '协作房间详情'" @ready="onReady">
    <template #breadcrumb>
      <NuxtLink to="/admin">管理后台</NuxtLink>
      <span aria-hidden="true">/</span>
      <NuxtLink to="/admin/rooms">协作房间</NuxtLink>
      <span aria-hidden="true">/</span>
      <span>{{ room?.name || roomId }}</span>
    </template>
    <div class="admin-page">
      <p v-if="notice" class="admin-success" role="status">{{ notice }}</p>
      <p v-if="error" class="admin-error" role="alert">
        {{ error }}
        <button type="button" class="admin-link" @click="load">重试</button>
      </p>
      <p v-if="loading" class="admin-card admin-empty" role="status">
        正在读取协作房间详情…
      </p>
      <template v-else-if="room">
        <section class="admin-card">
          <div class="admin-card__header">
            <div>
              <h2>基本信息</h2>
              <p>{{ room.name }}</p>
            </div>
            <div class="admin-actions">
              <NuxtLink
                class="admin-btn small"
                :to="`/admin/canvases/${room.canvasId}`"
              >
                查看画布详情
              </NuxtLink>
              <button
                type="button"
                class="admin-btn"
                :disabled="backingUp"
                @click="downloadBackup"
              >
                {{ backingUp ? "正在导出…" : "导出备份 JSON" }}
              </button>
            </div>
          </div>
          <dl class="admin-fields">
            <div class="admin-field-row">
              <dt>画布</dt>
              <dd>
                <NuxtLink
                  class="admin-link"
                  :to="`/admin/canvases/${room.canvasId}`"
                >
                  {{ room.name }}
                </NuxtLink>
              </dd>
            </div>
            <div class="admin-field-row">
              <dt>画布 ID</dt>
              <dd class="admin-mono">{{ room.canvasId }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>所有者</dt>
              <dd>
                <NuxtLink
                  class="admin-link"
                  :to="`/admin/users/${room.ownerId}`"
                >
                  {{ room.ownerName || room.ownerEmail }}
                </NuxtLink>
                <span class="admin-subtle"> （{{ room.ownerEmail }}） </span>
              </dd>
            </div>
            <div class="admin-field-row">
              <dt>工作空间</dt>
              <dd>
                <NuxtLink
                  class="admin-link"
                  :to="`/admin/workspaces/${room.workspaceId}`"
                >
                  {{ room.workspaceName }}
                </NuxtLink>
              </dd>
            </div>
            <div class="admin-field-row">
              <dt>Epoch</dt>
              <dd class="admin-mono">{{ room.epoch }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>Seq</dt>
              <dd>{{ room.seq }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>访问版本</dt>
              <dd>{{ room.accessRevision }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>元素数</dt>
              <dd>{{ room.elementCount }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>已删除</dt>
              <dd>{{ room.deleted ? "是" : "否" }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>回收时间</dt>
              <dd>{{ formatDateTime(room.recycledAt) }}</dd>
            </div>
          </dl>
        </section>

        <section class="admin-card">
          <div class="admin-card__header">
            <div>
              <h2>协作成员</h2>
              <p>共 {{ room.members.length }} 个</p>
            </div>
            <button
              type="button"
              class="admin-btn danger"
              :disabled="busy || !room.members.length"
              @click="clearMembers"
            >
              清空全部
            </button>
          </div>
          <div v-if="!room.members.length" class="admin-empty">
            该房间还没有协作成员。
          </div>
          <div v-else class="admin-table-wrap">
            <table class="admin-table">
              <thead>
                <tr>
                  <th scope="col">成员</th>
                  <th scope="col">用户 ID</th>
                  <th scope="col">角色</th>
                  <th scope="col">查看模式</th>
                  <th scope="col">Snapshot</th>
                  <th scope="col">
                    <span class="admin-sr-only">操作</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="member in room.members" :key="member.id">
                  <td>
                    <NuxtLink
                      class="admin-link"
                      :to="`/admin/users/${member.userId}`"
                    >
                      {{ member.name || member.userId }}
                    </NuxtLink>
                  </td>
                  <td class="admin-mono">{{ member.userId }}</td>
                  <td><AdminBadge :value="member.role" /></td>
                  <td><AdminBadge :value="member.viewMode" /></td>
                  <td class="admin-mono">{{ member.snapshotId || "—" }}</td>
                  <td class="admin-table__cell-actions">
                    <button
                      type="button"
                      class="admin-btn small danger"
                      :disabled="busy"
                      @click="removeMember(member)"
                    >
                      移除
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="admin-card">
          <div class="admin-card__header">
            <div>
              <h2>分享链接</h2>
              <p>共 {{ room.links.length }} 条</p>
            </div>
            <button
              type="button"
              class="admin-btn danger"
              :disabled="busy || !room.links.length"
              @click="clearLinks"
            >
              吊销全部
            </button>
          </div>
          <div v-if="!room.links.length" class="admin-empty">
            该房间没有分享链接。
          </div>
          <div v-else class="admin-table-wrap">
            <table class="admin-table">
              <thead>
                <tr>
                  <th scope="col">链接 ID</th>
                  <th scope="col">角色</th>
                  <th scope="col">查看模式</th>
                  <th scope="col">Snapshot</th>
                  <th scope="col">需要登录</th>
                  <th scope="col">到期时间</th>
                  <th scope="col">
                    <span class="admin-sr-only">操作</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="link in room.links" :key="link.id">
                  <td class="admin-mono" :title="link.id">
                    {{ shortId(link.id) }}
                  </td>
                  <td><AdminBadge :value="link.role" /></td>
                  <td><AdminBadge :value="link.viewMode" /></td>
                  <td class="admin-mono">{{ link.snapshotId || "—" }}</td>
                  <td>{{ link.requireLogin ? "是" : "否" }}</td>
                  <td class="admin-table__cell-nowrap">
                    {{
                      link.expiresAt === null
                        ? "永久"
                        : formatDateTime(link.expiresAt)
                    }}
                  </td>
                  <td class="admin-table__cell-actions">
                    <button
                      type="button"
                      class="admin-btn small danger"
                      :disabled="busy"
                      @click="revokeLink(link)"
                    >
                      吊销
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="admin-card">
          <div class="admin-card__header">
            <div>
              <h2>固定版本</h2>
              <p>共 {{ room.versions.length }} 个</p>
            </div>
          </div>
          <div v-if="!room.versions.length" class="admin-empty">
            该房间没有固定版本。
          </div>
          <div v-else class="admin-table-wrap">
            <table class="admin-table">
              <thead>
                <tr>
                  <th scope="col">标签</th>
                  <th scope="col">名称</th>
                  <th scope="col">Epoch / Seq</th>
                  <th scope="col">场景键</th>
                  <th scope="col">文件数</th>
                  <th scope="col">创建人</th>
                  <th scope="col">创建时间</th>
                  <th scope="col">
                    <span class="admin-sr-only">操作</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="version in room.versions" :key="version.id">
                  <td>{{ version.label }}</td>
                  <td>{{ version.name }}</td>
                  <td class="admin-mono admin-table__cell-nowrap">
                    {{ version.epoch }} / {{ version.seq }}
                  </td>
                  <td class="admin-mono admin-table__cell-truncate">
                    <span :title="version.sceneKey">
                      {{ shortId(version.sceneKey, 16) }}
                    </span>
                  </td>
                  <td>{{ version.fileCount }}</td>
                  <td class="admin-mono">{{ version.createdBy }}</td>
                  <td class="admin-table__cell-nowrap">
                    {{ formatDateTime(version.createdAt) }}
                  </td>
                  <td class="admin-table__cell-actions">
                    <button
                      type="button"
                      class="admin-btn small danger"
                      :disabled="busy"
                      @click="removeVersion(version)"
                    >
                      删除
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="admin-card">
          <div class="admin-card__header">
            <div>
              <h2>已登记图片文件</h2>
              <p>共 {{ room.files.length }} 个</p>
            </div>
          </div>
          <div v-if="!room.files.length" class="admin-empty">
            该房间没有已登记的图片文件。
          </div>
          <div v-else class="admin-table-wrap">
            <table class="admin-table">
              <thead>
                <tr>
                  <th scope="col">文件 ID</th>
                  <th scope="col">Object key</th>
                  <th scope="col">MIME 类型</th>
                  <th scope="col">创建时间</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="file in room.files" :key="file.id">
                  <td class="admin-mono">{{ file.id }}</td>
                  <td class="admin-mono admin-table__cell-truncate">
                    <span :title="file.objectKey">{{ file.objectKey }}</span>
                  </td>
                  <td>{{ file.mimeType }}</td>
                  <td class="admin-table__cell-nowrap">
                    {{ formatDateTime(file.created) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </template>
    </div>
  </AdminShell>
</template>

<style scoped>
.admin-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
</style>
