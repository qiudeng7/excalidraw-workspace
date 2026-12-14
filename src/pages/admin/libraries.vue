<script setup lang="ts">
import { ref } from "vue";
import type { AdminLibraryRecord } from "#shared/admin";
import AdminPagination from "~/components/admin/AdminPagination.vue";
import AdminShell from "~/components/admin/AdminShell.vue";
import { formatDateTime } from "~/components/admin/format";
import { actionError } from "~/components/admin/resourceActions";
import { adminApi } from "~/lib/adminApi";
import { confirmDialog } from "~/lib/dialogs";

const pageSize = 20;
const libraries = ref<AdminLibraryRecord[]>([]);
const total = ref(0);
const page = ref(1);
const query = ref("");
const loading = ref(true);
const busy = ref(false);
const error = ref("");
const notice = ref("");

function listParams() {
  return {
    page: page.value,
    pageSize,
    q: query.value.trim(),
  };
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    let result = await adminApi.libraries.list(listParams());

    if (!result.items.length && result.total > 0 && page.value > 1) {
      page.value = Math.max(1, Math.ceil(result.total / pageSize));
      result = await adminApi.libraries.list(listParams());
    }

    libraries.value = result.items;
    total.value = result.total;
  } catch (cause) {
    error.value = actionError(cause, "无法读取个人素材库列表，请重试");
  } finally {
    loading.value = false;
  }
}

function applyFilters() {
  page.value = 1;
  void load();
}

function changePage(next: number) {
  page.value = next;
  void load();
}

async function reset(library: AdminLibraryRecord) {
  if (busy.value) return;
  const confirmed = await confirmDialog({
    title: "清空重置素材库",
    message: `确定清空 ${library.userEmail} 的个人素材库？素材库内容会被移除，revision 会递增。`,
    confirmLabel: "清空重置",
    danger: true,
  });

  if (!confirmed) return;
  busy.value = true;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.libraries.reset(library.userId);
    notice.value = `已清空重置 ${library.userEmail} 的个人素材库。`;
    await load();
  } catch (cause) {
    error.value = actionError(cause, "重置素材库失败，请重试");
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <AdminShell title="个人素材库" @ready="load">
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
              placeholder="按用户邮箱或昵称搜索"
            />
          </label>
          <button class="admin-btn primary" type="submit">搜索</button>
        </form>
      </section>
      <section class="admin-card">
        <div v-if="loading" class="admin-empty" role="status">
          正在读取个人素材库…
        </div>
        <template v-else-if="!error">
          <div v-if="!libraries.length" class="admin-empty">
            没有符合条件的个人素材库。
          </div>
          <template v-else>
            <div class="admin-table-wrap">
              <table class="admin-table">
                <thead>
                  <tr>
                    <th scope="col">用户</th>
                    <th scope="col">Revision</th>
                    <th scope="col">Object key</th>
                    <th scope="col">更新时间</th>
                    <th scope="col">
                      <span class="admin-sr-only">操作</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="library in libraries" :key="library.userId">
                    <td>
                      <div class="admin-owner-cell">
                        <NuxtLink
                          class="admin-link"
                          :to="`/admin/users/${library.userId}`"
                        >
                          {{ library.userName || library.userEmail }}
                        </NuxtLink>
                        <span class="admin-subtle">
                          {{ library.userEmail }}
                        </span>
                      </div>
                    </td>
                    <td>{{ library.revision }}</td>
                    <td class="admin-mono admin-table__cell-truncate">
                      <span :title="library.objectKey || ''">
                        {{ library.objectKey || "—" }}
                      </span>
                    </td>
                    <td class="admin-table__cell-nowrap">
                      {{ formatDateTime(library.updatedAt) }}
                    </td>
                    <td class="admin-table__cell-actions">
                      <button
                        type="button"
                        class="admin-btn small danger"
                        :disabled="busy || !library.objectKey"
                        :title="
                          library.objectKey
                            ? undefined
                            : '素材库当前没有存储对象，无需重置'
                        "
                        @click="reset(library)"
                      >
                        清空重置
                      </button>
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
