<script setup lang="ts">
import { ref } from "vue";
import type { AdminRoomSummary } from "#shared/admin";
import AdminBadge from "~/components/admin/AdminBadge.vue";
import AdminPagination from "~/components/admin/AdminPagination.vue";
import AdminShell from "~/components/admin/AdminShell.vue";
import { formatCount, formatDateTime } from "~/components/admin/format";
import { actionError } from "~/components/admin/resourceActions";
import { adminApi } from "~/lib/adminApi";

const pageSize = 20;
const rooms = ref<AdminRoomSummary[]>([]);
const total = ref(0);
const page = ref(1);
const query = ref("");
const ownerId = ref("");
const status = ref<"" | "active" | "recycled" | "deleted">("");
const loading = ref(true);
const error = ref("");

function listParams() {
  return {
    page: page.value,
    pageSize,
    q: query.value.trim(),
    ownerId: ownerId.value.trim(),
    status: status.value,
  };
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    let result = await adminApi.rooms.list(listParams());

    if (!result.items.length && result.total > 0 && page.value > 1) {
      page.value = Math.max(1, Math.ceil(result.total / pageSize));
      result = await adminApi.rooms.list(listParams());
    }

    rooms.value = result.items;
    total.value = result.total;
  } catch (cause) {
    error.value = actionError(cause, "无法读取协作房间列表，请重试");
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
  ownerId.value = "";
  status.value = "";
  page.value = 1;
  void load();
}

function changePage(next: number) {
  page.value = next;
  void load();
}
</script>

<template>
  <AdminShell title="协作房间" @ready="load">
    <div class="admin-page">
      <p v-if="error" class="admin-error" role="alert">{{ error }}</p>
      <section class="admin-card">
        <form class="admin-toolbar" @submit.prevent="applyFilters">
          <label class="admin-field admin-field--grow">
            <span>搜索</span>
            <input
              v-model="query"
              class="admin-input"
              type="search"
              placeholder="按画布名、空间名、所有者邮箱或昵称搜索"
            />
          </label>
          <label class="admin-field">
            <span>所有者 ID</span>
            <input
              v-model="ownerId"
              class="admin-input"
              spellcheck="false"
              placeholder="按所有者用户 ID 筛选"
            />
          </label>
          <label class="admin-field">
            <span>状态</span>
            <select v-model="status" class="admin-select">
              <option value="">全部状态</option>
              <option value="active">活跃</option>
              <option value="recycled">回收中</option>
              <option value="deleted">已删除</option>
            </select>
          </label>
          <button class="admin-btn primary" type="submit">搜索</button>
          <button class="admin-btn" type="button" @click="resetFilters">
            重置
          </button>
        </form>
      </section>
      <section class="admin-card">
        <div v-if="loading" class="admin-empty" role="status">
          正在读取协作房间…
        </div>
        <template v-else-if="!error">
          <div v-if="!rooms.length" class="admin-empty">
            没有符合条件的协作房间。
          </div>
          <template v-else>
            <div class="admin-table-wrap">
              <table class="admin-table">
                <thead>
                  <tr>
                    <th scope="col">画布</th>
                    <th scope="col">所有者</th>
                    <th scope="col">工作空间</th>
                    <th scope="col">同步模式</th>
                    <th scope="col">Epoch / Seq</th>
                    <th scope="col">房间数据</th>
                    <th scope="col">状态</th>
                    <th scope="col">更新时间</th>
                    <th scope="col">
                      <span class="admin-sr-only">操作</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="room in rooms" :key="room.canvasId">
                    <td>
                      <NuxtLink
                        class="admin-link"
                        :to="`/admin/rooms/${room.canvasId}`"
                      >
                        {{ room.name }}
                      </NuxtLink>
                    </td>
                    <td>
                      <div class="admin-owner-cell">
                        <NuxtLink
                          class="admin-link"
                          :to="`/admin/users/${room.ownerId}`"
                        >
                          {{ room.ownerName || room.ownerEmail }}
                        </NuxtLink>
                        <span class="admin-subtle">
                          {{ room.ownerEmail }}
                        </span>
                      </div>
                    </td>
                    <td>
                      <NuxtLink
                        class="admin-link"
                        :to="`/admin/workspaces/${room.workspaceId}`"
                      >
                        {{ room.workspaceName }}
                      </NuxtLink>
                    </td>
                    <td><AdminBadge :value="room.syncMode" /></td>
                    <td class="admin-mono admin-table__cell-nowrap">
                      {{ room.epoch || "—" }} / {{ formatCount(room.seq) }}
                    </td>
                    <td>
                      <div class="admin-room-counts">
                        <span>成员 {{ formatCount(room.memberCount) }}</span>
                        <span>链接 {{ formatCount(room.linkCount) }}</span>
                        <span>版本 {{ formatCount(room.versionCount) }}</span>
                        <span>文件 {{ formatCount(room.fileCount) }}</span>
                      </div>
                    </td>
                    <td><AdminBadge :value="room.roomStatus" /></td>
                    <td class="admin-table__cell-nowrap">
                      {{ formatDateTime(room.updatedAt) }}
                    </td>
                    <td class="admin-table__cell-actions">
                      <NuxtLink
                        class="admin-btn small"
                        :to="`/admin/rooms/${room.canvasId}`"
                      >
                        详情
                      </NuxtLink>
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
.admin-room-counts {
  display: flex;
  flex-direction: column;
  gap: 2px;
  color: var(--app-muted);
  font-size: 11px;
  white-space: nowrap;
}
.admin-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
</style>
