<script setup lang="ts">
import { ref, watch } from "vue";
import { useRoute } from "vue-router";
import type { AdminFolderSummary } from "#shared/admin";
import AdminBadge from "~/components/admin/AdminBadge.vue";
import AdminPagination from "~/components/admin/AdminPagination.vue";
import AdminShell from "~/components/admin/AdminShell.vue";
import { formatDateTime, shortId } from "~/components/admin/format";
import {
  actionError,
  confirmPurge,
  confirmRecycle,
  promptResourceName,
} from "~/components/admin/resourceActions";
import { adminApi } from "~/lib/adminApi";

const route = useRoute();
const pageSize = 20;
const folders = ref<AdminFolderSummary[]>([]);
const total = ref(0);
const page = ref(1);
const query = ref("");
const status = ref<"" | "active" | "recycled" | "purging">("");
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
    workspaceId: workspaceId.value.trim(),
    userId: userId.value.trim(),
  };
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    let result = await adminApi.folders.list(listParams());

    if (!result.items.length && result.total > 0 && page.value > 1) {
      page.value = Math.max(1, Math.ceil(result.total / pageSize));
      result = await adminApi.folders.list(listParams());
    }

    folders.value = result.items;
    total.value = result.total;
  } catch (cause) {
    error.value = actionError(cause, "无法读取文件夹列表，请重试");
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
  workspaceId.value = "";
  userId.value = "";
  page.value = 1;
  void load();
}

function changePage(next: number) {
  page.value = next;
  void load();
}

async function rename(folder: AdminFolderSummary) {
  if (actingId.value) return;
  const name = await promptResourceName("文件夹", folder.name);

  if (name === null) return;
  if (!name.trim()) {
    error.value = "名称不能为空。";

    return;
  }

  actingId.value = folder.id;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.folders.rename(folder.id, name.trim());
    notice.value = `已重命名文件夹为“${name.trim()}”。`;
    await load();
  } catch (cause) {
    error.value = actionError(cause, "重命名失败，请重试");
  } finally {
    actingId.value = "";
  }
}

async function recycle(folder: AdminFolderSummary) {
  if (actingId.value) return;
  if (!(await confirmRecycle("文件夹", folder.name))) return;
  actingId.value = folder.id;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.folders.recycle(folder.id);
    notice.value = `已将文件夹“${folder.name}”移入回收站。`;
    await load();
  } catch (cause) {
    error.value = actionError(cause, "移入回收站失败，请重试");
  } finally {
    actingId.value = "";
  }
}

async function restore(folder: AdminFolderSummary) {
  if (actingId.value) return;
  actingId.value = folder.id;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.folders.restore(folder.id);
    notice.value = `已恢复文件夹“${folder.name}”。`;
    await load();
  } catch (cause) {
    error.value = actionError(cause, "恢复文件夹失败，请重试");
  } finally {
    actingId.value = "";
  }
}

async function purge(folder: AdminFolderSummary) {
  if (actingId.value) return;
  if (!(await confirmPurge("文件夹", folder.name))) return;
  actingId.value = folder.id;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.folders.purge(folder.id);
    notice.value = `已彻底删除文件夹“${folder.name}”。`;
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
  <AdminShell title="文件夹" @ready="onReady">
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
              placeholder="按文件夹名称搜索"
            />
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
          正在读取文件夹…
        </div>
        <template v-else-if="!error">
          <div v-if="!folders.length" class="admin-empty">
            没有符合条件的文件夹。
          </div>
          <template v-else>
            <div class="admin-table-wrap">
              <table class="admin-table">
                <thead>
                  <tr>
                    <th scope="col">名称</th>
                    <th scope="col">所属空间</th>
                    <th scope="col">所有者</th>
                    <th scope="col">父文件夹</th>
                    <th scope="col">位置</th>
                    <th scope="col">状态</th>
                    <th scope="col">更新时间</th>
                    <th scope="col">
                      <span class="admin-sr-only">操作</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="folder in folders" :key="folder.id">
                    <td>{{ folder.name }}</td>
                    <td>
                      <NuxtLink
                        class="admin-link"
                        :to="`/admin/workspaces/${folder.workspaceId}`"
                      >
                        {{ folder.workspaceName }}
                      </NuxtLink>
                    </td>
                    <td>
                      <div class="admin-owner-cell">
                        <NuxtLink
                          class="admin-link"
                          :to="`/admin/users/${folder.userId}`"
                        >
                          {{ folder.ownerName || folder.ownerEmail }}
                        </NuxtLink>
                        <span class="admin-subtle">
                          {{ folder.ownerEmail }}
                        </span>
                      </div>
                    </td>
                    <td class="admin-mono" :title="folder.parentId || ''">
                      {{ folder.parentId ? shortId(folder.parentId, 12) : "—" }}
                    </td>
                    <td>{{ folder.position }}</td>
                    <td>
                      <AdminBadge :value="folder.status" />
                      <span v-if="folder.deletedAt" class="admin-subtle">
                        {{ formatDateTime(folder.deletedAt) }}
                      </span>
                    </td>
                    <td class="admin-table__cell-nowrap">
                      {{ formatDateTime(folder.updatedAt) }}
                    </td>
                    <td class="admin-table__cell-actions">
                      <div class="admin-actions admin-actions--end">
                        <button
                          type="button"
                          class="admin-btn small"
                          :disabled="
                            actingId === folder.id ||
                            folder.status === 'purging'
                          "
                          @click="rename(folder)"
                        >
                          改名
                        </button>
                        <button
                          v-if="folder.status === 'active'"
                          type="button"
                          class="admin-btn small"
                          :disabled="actingId === folder.id"
                          @click="recycle(folder)"
                        >
                          移入回收站
                        </button>
                        <button
                          v-if="folder.status === 'recycled'"
                          type="button"
                          class="admin-btn small"
                          :disabled="actingId === folder.id"
                          @click="restore(folder)"
                        >
                          恢复
                        </button>
                        <button
                          v-if="folder.status !== 'purging'"
                          type="button"
                          class="admin-btn small danger"
                          :disabled="actingId === folder.id"
                          @click="purge(folder)"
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
