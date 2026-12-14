<script setup lang="ts">
import { ref, watch } from "vue";
import { useRoute } from "vue-router";
import type { AdminCanvasSummary } from "#shared/admin";
import AdminBadge from "~/components/admin/AdminBadge.vue";
import AdminCopyCanvasDialog from "~/components/admin/AdminCopyCanvasDialog.vue";
import AdminPagination from "~/components/admin/AdminPagination.vue";
import AdminShell from "~/components/admin/AdminShell.vue";
import { formatDateTime } from "~/components/admin/format";
import {
  actionError,
  confirmPurge,
  confirmRecycle,
  promptResourceName,
} from "~/components/admin/resourceActions";
import { adminApi } from "~/lib/adminApi";

const route = useRoute();
const pageSize = 20;
const canvases = ref<AdminCanvasSummary[]>([]);
const total = ref(0);
const page = ref(1);
const query = ref("");
const status = ref<"" | "active" | "recycled" | "purging">("");
const syncMode = ref<"" | "legacy" | "preparing" | "collaborative">("");
const workspaceId = ref(queryText(route.query.workspaceId));
const userId = ref(queryText(route.query.userId));
const loading = ref(true);
const actingId = ref("");
const error = ref("");
const notice = ref("");

function queryText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];

  return "";
}

function listParams() {
  return {
    page: page.value,
    pageSize,
    q: query.value.trim(),
    status: status.value,
    syncMode: syncMode.value,
    workspaceId: workspaceId.value.trim(),
    userId: userId.value.trim(),
  };
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    let result = await adminApi.canvases.list(listParams());

    if (!result.items.length && result.total > 0 && page.value > 1) {
      page.value = Math.max(1, Math.ceil(result.total / pageSize));
      result = await adminApi.canvases.list(listParams());
    }

    canvases.value = result.items;
    total.value = result.total;
  } catch (cause) {
    error.value = actionError(cause, "无法读取画布列表，请重试");
  } finally {
    loading.value = false;
  }
}

function applyFilters() {
  page.value = 1;
  void load();
}

function resetFilters() {
  query.value = "";
  status.value = "";
  syncMode.value = "";
  workspaceId.value = "";
  userId.value = "";
  page.value = 1;
  void load();
}

function changePage(next: number) {
  page.value = next;
  void load();
}

async function rename(canvas: AdminCanvasSummary) {
  if (actingId.value) return;
  const name = await promptResourceName("画布", canvas.name);

  if (name === null) return;
  if (!name.trim()) {
    error.value = "名称不能为空。";

    return;
  }

  actingId.value = canvas.id;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.canvases.rename(canvas.id, name.trim());
    notice.value = `已重命名画布为“${name.trim()}”。`;
    await load();
  } catch (cause) {
    error.value = actionError(cause, "重命名失败，请重试");
  } finally {
    actingId.value = "";
  }
}

async function recycle(canvas: AdminCanvasSummary) {
  if (actingId.value) return;
  if (!(await confirmRecycle("画布", canvas.name))) return;
  actingId.value = canvas.id;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.canvases.recycle(canvas.id);
    notice.value = `已将画布“${canvas.name}”移入回收站。`;
    await load();
  } catch (cause) {
    error.value = actionError(cause, "移入回收站失败，请重试");
  } finally {
    actingId.value = "";
  }
}

async function restore(canvas: AdminCanvasSummary) {
  if (actingId.value) return;
  actingId.value = canvas.id;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.canvases.restore(canvas.id);
    notice.value = `已恢复画布“${canvas.name}”。`;
    await load();
  } catch (cause) {
    error.value = actionError(cause, "恢复画布失败，请重试");
  } finally {
    actingId.value = "";
  }
}

async function purge(canvas: AdminCanvasSummary) {
  if (actingId.value) return;
  if (!(await confirmPurge("画布", canvas.name))) return;
  actingId.value = canvas.id;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.canvases.purge(canvas.id);
    notice.value = `已彻底删除画布“${canvas.name}”。`;
    await load();
  } catch (cause) {
    error.value = actionError(cause, "彻底删除失败，请重试");
  } finally {
    actingId.value = "";
  }
}

const ready = ref(false);

function onReady() {
  ready.value = true;
  void load();
}

watch(
  () => [route.query.workspaceId, route.query.userId],
  ([nextWorkspaceId, nextUserId]) => {
    workspaceId.value = queryText(nextWorkspaceId);
    userId.value = queryText(nextUserId);
    page.value = 1;
    if (ready.value) void load();
  },
);
</script>

<template>
  <AdminShell title="画布" @ready="onReady">
    <div class="admin-page">
      <p v-if="notice" class="admin-success" role="status">{{ notice }}</p>
      <p v-if="error" class="admin-error" role="alert">{{ error }}</p>
      <section class="admin-card">
        <form class="admin-toolbar" @submit.prevent="applyFilters">
          <label class="admin-field admin-field--grow">
            <span>搜索</span>
            <input
              v-model="query"
              class="admin-input"
              type="search"
              placeholder="按画布名称搜索"
            />
          </label>
          <label class="admin-field">
            <span>同步模式</span>
            <select v-model="syncMode" class="admin-select">
              <option value="">全部模式</option>
              <option value="legacy">旧版</option>
              <option value="preparing">准备中</option>
              <option value="collaborative">协作</option>
            </select>
          </label>
          <label class="admin-field">
            <span>状态</span>
            <select v-model="status" class="admin-select">
              <option value="">全部状态</option>
              <option value="active">正常</option>
              <option value="recycled">回收中</option>
              <option value="purging">清理中</option>
            </select>
          </label>
          <label class="admin-field">
            <span>工作空间 ID</span>
            <input
              v-model="workspaceId"
              class="admin-input"
              spellcheck="false"
              placeholder="按所属空间筛选"
            />
          </label>
          <label class="admin-field">
            <span>用户 ID</span>
            <input
              v-model="userId"
              class="admin-input"
              spellcheck="false"
              placeholder="按所有者筛选"
            />
          </label>
          <button class="admin-btn primary" type="submit">搜索</button>
          <button class="admin-btn" type="button" @click="resetFilters">
            重置
          </button>
        </form>
      </section>
      <section class="admin-card">
        <div v-if="loading" class="admin-empty" role="status">
          正在读取画布…
        </div>
        <template v-else-if="!error">
          <div v-if="!canvases.length" class="admin-empty">
            没有符合条件的画布。
          </div>
          <template v-else>
            <div class="admin-table-wrap">
              <table class="admin-table">
                <thead>
                  <tr>
                    <th scope="col">名称</th>
                    <th scope="col">工作空间</th>
                    <th scope="col">所有者</th>
                    <th scope="col">同步模式</th>
                    <th scope="col">状态</th>
                    <th scope="col">Revision</th>
                    <th scope="col">更新时间</th>
                    <th scope="col">
                      <span class="admin-sr-only">操作</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="canvas in canvases" :key="canvas.id">
                    <td>
                      <NuxtLink
                        class="admin-link"
                        :to="`/admin/canvases/${canvas.id}`"
                      >
                        {{ canvas.name }}
                      </NuxtLink>
                    </td>
                    <td>
                      <NuxtLink
                        class="admin-link"
                        :to="`/admin/workspaces/${canvas.workspaceId}`"
                      >
                        {{ canvas.workspaceName }}
                      </NuxtLink>
                    </td>
                    <td>
                      <div class="admin-owner-cell">
                        <NuxtLink
                          class="admin-link"
                          :to="`/admin/users/${canvas.userId}`"
                        >
                          {{ canvas.ownerName || canvas.ownerEmail }}
                        </NuxtLink>
                        <span class="admin-subtle">
                          {{ canvas.ownerEmail }}
                        </span>
                      </div>
                    </td>
                    <td><AdminBadge :value="canvas.syncMode" /></td>
                    <td>
                      <AdminBadge :value="canvas.status" />
                      <span v-if="canvas.deletedAt" class="admin-subtle">
                        {{ formatDateTime(canvas.deletedAt) }}
                      </span>
                    </td>
                    <td>{{ canvas.revision }}</td>
                    <td class="admin-table__cell-nowrap">
                      {{ formatDateTime(canvas.updatedAt) }}
                    </td>
                    <td class="admin-table__cell-actions">
                      <div class="admin-actions admin-actions--end">
                        <NuxtLink
                          class="admin-btn small"
                          :to="`/admin/canvases/${canvas.id}`"
                        >
                          详情
                        </NuxtLink>
                        <NuxtLink
                          class="admin-btn small"
                          :to="`/admin/canvases/${canvas.id}/preview`"
                        >
                          只读预览
                        </NuxtLink>
                        <AdminCopyCanvasDialog
                          :canvas-id="canvas.id"
                          :canvas-name="canvas.name"
                        />
                        <NuxtLink
                          v-if="canvas.roomEpoch"
                          class="admin-btn small"
                          :to="`/admin/rooms/${canvas.id}`"
                        >
                          协作房间
                        </NuxtLink>
                        <button
                          type="button"
                          class="admin-btn small"
                          :disabled="
                            actingId === canvas.id ||
                            canvas.status === 'purging'
                          "
                          @click="rename(canvas)"
                        >
                          改名
                        </button>
                        <button
                          v-if="canvas.status === 'active'"
                          type="button"
                          class="admin-btn small"
                          :disabled="actingId === canvas.id"
                          @click="recycle(canvas)"
                        >
                          移入回收站
                        </button>
                        <button
                          v-if="canvas.status === 'recycled'"
                          type="button"
                          class="admin-btn small"
                          :disabled="actingId === canvas.id"
                          @click="restore(canvas)"
                        >
                          恢复
                        </button>
                        <button
                          v-if="canvas.status !== 'purging'"
                          type="button"
                          class="admin-btn small danger"
                          :disabled="actingId === canvas.id"
                          @click="purge(canvas)"
                        >
                          彻底删除
                        </button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <AdminPagination
              :page="page"
              :page-size="pageSize"
              :total="total"
              @update:page="changePage"
            />
          </template>
        </template>
      </section>
    </div>
  </AdminShell>
</template>

<style scoped>
.admin-owner-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 150px;
}
.admin-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
</style>
