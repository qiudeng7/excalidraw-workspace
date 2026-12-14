<script setup lang="ts">
import { ref, watch } from "vue";
import { useRoute } from "vue-router";
import type { AdminWorkspaceSummary } from "#shared/admin";
import AdminBadge from "~/components/admin/AdminBadge.vue";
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
const workspaces = ref<AdminWorkspaceSummary[]>([]);
const total = ref(0);
const page = ref(1);
const query = ref("");
const status = ref<"" | "active" | "recycled" | "purging">("");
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
    userId: userId.value.trim(),
  };
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    let result = await adminApi.workspaces.list(listParams());

    if (!result.items.length && result.total > 0 && page.value > 1) {
      page.value = Math.max(1, Math.ceil(result.total / pageSize));
      result = await adminApi.workspaces.list(listParams());
    }

    workspaces.value = result.items;
    total.value = result.total;
  } catch (cause) {
    error.value = actionError(cause, "无法读取工作空间列表，请重试");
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
  userId.value = "";
  page.value = 1;
  void load();
}

function changePage(next: number) {
  page.value = next;
  void load();
}

async function rename(workspace: AdminWorkspaceSummary) {
  if (actingId.value) return;
  const name = await promptResourceName("工作空间", workspace.name);

  if (name === null) return;
  if (!name.trim()) {
    error.value = "名称不能为空。";

    return;
  }

  actingId.value = workspace.id;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.workspaces.rename(workspace.id, name.trim());
    notice.value = `已重命名工作空间为“${name.trim()}”。`;
    await load();
  } catch (cause) {
    error.value = actionError(cause, "重命名失败，请重试");
  } finally {
    actingId.value = "";
  }
}

async function recycle(workspace: AdminWorkspaceSummary) {
  if (actingId.value) return;
  if (!(await confirmRecycle("工作空间", workspace.name))) return;
  actingId.value = workspace.id;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.workspaces.recycle(workspace.id);
    notice.value = `已将工作空间“${workspace.name}”移入回收站。`;
    await load();
  } catch (cause) {
    error.value = actionError(cause, "移入回收站失败，请重试");
  } finally {
    actingId.value = "";
  }
}

async function restore(workspace: AdminWorkspaceSummary) {
  if (actingId.value) return;
  actingId.value = workspace.id;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.workspaces.restore(workspace.id);
    notice.value = `已恢复工作空间“${workspace.name}”。`;
    await load();
  } catch (cause) {
    error.value = actionError(cause, "恢复工作空间失败，请重试");
  } finally {
    actingId.value = "";
  }
}

async function purge(workspace: AdminWorkspaceSummary) {
  if (actingId.value) return;
  if (!(await confirmPurge("工作空间", workspace.name))) return;
  actingId.value = workspace.id;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.workspaces.purge(workspace.id);
    notice.value = `已彻底删除工作空间“${workspace.name}”。`;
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
  () => route.query.userId,
  (value) => {
    userId.value = queryText(value);
    page.value = 1;
    if (ready.value) void load();
  },
);
</script>

<template>
  <AdminShell title="工作空间" @ready="onReady">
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
              placeholder="按工作空间名称搜索"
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
            <span>用户 ID</span>
            <input
              v-model="userId"
              class="admin-input"
              spellcheck="false"
              placeholder="按所有者用户 ID 筛选"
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
          正在读取工作空间…
        </div>
        <template v-else-if="!error">
          <div v-if="!workspaces.length" class="admin-empty">
            没有符合条件的工作空间。
          </div>
          <template v-else>
            <div class="admin-table-wrap">
              <table class="admin-table">
                <thead>
                  <tr>
                    <th scope="col">名称</th>
                    <th scope="col">所有者</th>
                    <th scope="col">文件夹</th>
                    <th scope="col">画布</th>
                    <th scope="col">状态</th>
                    <th scope="col">更新时间</th>
                    <th scope="col">
                      <span class="admin-sr-only">操作</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="workspace in workspaces" :key="workspace.id">
                    <td>
                      <NuxtLink
                        class="admin-link"
                        :to="`/admin/workspaces/${workspace.id}`"
                      >
                        {{ workspace.name }}
                      </NuxtLink>
                    </td>
                    <td>
                      <div class="admin-owner-cell">
                        <NuxtLink
                          class="admin-link"
                          :to="`/admin/users/${workspace.userId}`"
                        >
                          {{ workspace.ownerName || workspace.ownerEmail }}
                        </NuxtLink>
                        <span class="admin-subtle">
                          {{ workspace.ownerEmail }}
                        </span>
                      </div>
                    </td>
                    <td>{{ workspace.folderCount }}</td>
                    <td>{{ workspace.canvasCount }}</td>
                    <td>
                      <AdminBadge :value="workspace.status" />
                      <span
                        v-if="workspace.deletedAt"
                        class="admin-subtle admin-table__cell-nowrap"
                      >
                        {{ formatDateTime(workspace.deletedAt) }}
                      </span>
                    </td>
                    <td class="admin-table__cell-nowrap">
                      {{ formatDateTime(workspace.updatedAt) }}
                    </td>
                    <td class="admin-table__cell-actions">
                      <div class="admin-actions admin-actions--end">
                        <NuxtLink
                          class="admin-btn small"
                          :to="`/admin/workspaces/${workspace.id}`"
                        >
                          详情
                        </NuxtLink>
                        <button
                          type="button"
                          class="admin-btn small"
                          :disabled="
                            actingId === workspace.id ||
                            workspace.status === 'purging'
                          "
                          @click="rename(workspace)"
                        >
                          改名
                        </button>
                        <button
                          v-if="workspace.status === 'active'"
                          type="button"
                          class="admin-btn small"
                          :disabled="actingId === workspace.id"
                          @click="recycle(workspace)"
                        >
                          移入回收站
                        </button>
                        <button
                          v-if="workspace.status === 'recycled'"
                          type="button"
                          class="admin-btn small"
                          :disabled="actingId === workspace.id"
                          @click="restore(workspace)"
                        >
                          恢复
                        </button>
                        <button
                          v-if="workspace.status !== 'purging'"
                          type="button"
                          class="admin-btn small danger"
                          :disabled="actingId === workspace.id"
                          @click="purge(workspace)"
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
