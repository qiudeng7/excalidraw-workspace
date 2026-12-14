<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import type { AdminWorkspaceDetail } from "#shared/admin";
import AdminBadge from "~/components/admin/AdminBadge.vue";
import AdminCopyCanvasDialog from "~/components/admin/AdminCopyCanvasDialog.vue";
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
const router = useRouter();
const workspaceId = computed(() => String(route.params.id));
const workspace = ref<AdminWorkspaceDetail | null>(null);
const loading = ref(true);
const acting = ref(false);
const error = ref("");
const notice = ref("");

async function load() {
  loading.value = true;
  error.value = "";
  try {
    workspace.value = await adminApi.workspaces.get(workspaceId.value);
  } catch (cause) {
    error.value = actionError(cause, "无法读取工作空间详情，请重试");
  } finally {
    loading.value = false;
  }
}

async function rename() {
  if (acting.value || !workspace.value) return;
  const name = await promptResourceName("工作空间", workspace.value.name);

  if (name === null) return;
  if (!name.trim()) {
    error.value = "名称不能为空。";

    return;
  }

  acting.value = true;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.workspaces.rename(workspaceId.value, name.trim());
    notice.value = `已重命名工作空间为“${name.trim()}”。`;
    await load();
  } catch (cause) {
    error.value = actionError(cause, "重命名失败，请重试");
  } finally {
    acting.value = false;
  }
}

async function recycle() {
  if (acting.value || !workspace.value) return;
  if (!(await confirmRecycle("工作空间", workspace.value.name))) return;
  acting.value = true;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.workspaces.recycle(workspaceId.value);
    notice.value = "已将工作空间移入回收站。";
    await load();
  } catch (cause) {
    error.value = actionError(cause, "移入回收站失败，请重试");
  } finally {
    acting.value = false;
  }
}

async function restore() {
  if (acting.value || !workspace.value) return;
  acting.value = true;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.workspaces.restore(workspaceId.value);
    notice.value = "已恢复工作空间。";
    await load();
  } catch (cause) {
    error.value = actionError(cause, "恢复工作空间失败，请重试");
  } finally {
    acting.value = false;
  }
}

async function purge() {
  if (acting.value || !workspace.value) return;
  if (!(await confirmPurge("工作空间", workspace.value.name))) return;
  acting.value = true;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.workspaces.purge(workspaceId.value);
    await router.push("/admin/workspaces");
  } catch (cause) {
    error.value = actionError(cause, "彻底删除失败，请重试");
  } finally {
    acting.value = false;
  }
}

const ready = ref(false);

function onReady() {
  ready.value = true;
  void load();
}

watch(workspaceId, () => {
  if (ready.value) void load();
});
</script>

<template>
  <AdminShell :title="workspace?.name || '工作空间详情'" @ready="onReady">
    <template #breadcrumb>
      <NuxtLink to="/admin">管理后台</NuxtLink>
      <span aria-hidden="true">/</span>
      <NuxtLink to="/admin/workspaces">工作空间</NuxtLink>
      <span aria-hidden="true">/</span>
      <span>{{ workspace?.name || workspaceId }}</span>
    </template>
    <div class="admin-page">
      <p v-if="notice" class="admin-success" role="status">{{ notice }}</p>
      <p v-if="error" class="admin-error" role="alert">
        {{ error }}
        <button type="button" class="admin-link" @click="load">重试</button>
      </p>
      <p v-if="loading" class="admin-card admin-empty" role="status">
        正在读取工作空间详情…
      </p>
      <template v-else-if="workspace">
        <section class="admin-card">
          <div class="admin-card__header">
            <div>
              <h2>工作空间信息</h2>
              <p>{{ workspace.name }}</p>
            </div>
            <div class="admin-actions">
              <button
                type="button"
                class="admin-btn"
                :disabled="acting || workspace.status === 'purging'"
                @click="rename"
              >
                改名
              </button>
              <button
                v-if="workspace.status === 'active'"
                type="button"
                class="admin-btn danger"
                :disabled="acting"
                @click="recycle"
              >
                移入回收站
              </button>
              <button
                v-if="workspace.status === 'recycled'"
                type="button"
                class="admin-btn"
                :disabled="acting"
                @click="restore"
              >
                恢复
              </button>
              <button
                v-if="workspace.status !== 'purging'"
                type="button"
                class="admin-btn danger"
                :disabled="acting"
                @click="purge"
              >
                彻底删除
              </button>
            </div>
          </div>
          <dl class="admin-fields">
            <div class="admin-field-row">
              <dt>工作空间 ID</dt>
              <dd class="admin-mono">{{ workspace.id }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>名称</dt>
              <dd>{{ workspace.name }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>所有者</dt>
              <dd>
                <NuxtLink
                  class="admin-link"
                  :to="`/admin/users/${workspace.userId}`"
                >
                  {{ workspace.ownerName || workspace.ownerEmail }}
                </NuxtLink>
                <span class="admin-subtle">
                  （{{ workspace.ownerEmail }}）
                </span>
              </dd>
            </div>
            <div class="admin-field-row">
              <dt>状态</dt>
              <dd>
                <AdminBadge :value="workspace.status" />
                <span v-if="workspace.deleting" class="admin-subtle">
                  删除处理中
                </span>
              </dd>
            </div>
            <div class="admin-field-row">
              <dt>文件夹 / 画布</dt>
              <dd>
                {{ workspace.folderCount }} 个文件夹，{{
                  workspace.canvasCount
                }}
                张画布
              </dd>
            </div>
            <div class="admin-field-row">
              <dt>目录版本</dt>
              <dd>{{ workspace.catalogRevision }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>删除时间</dt>
              <dd>{{ formatDateTime(workspace.deletedAt) }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>创建时间</dt>
              <dd>{{ formatDateTime(workspace.createdAt) }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>更新时间</dt>
              <dd>{{ formatDateTime(workspace.updatedAt) }}</dd>
            </div>
          </dl>
        </section>

        <section class="admin-card">
          <div class="admin-card__header">
            <div>
              <h2>子文件夹</h2>
              <p>共 {{ workspace.folders.length }} 个，包含回收站中的条目。</p>
            </div>
            <NuxtLink
              class="admin-btn small"
              :to="`/admin/folders?workspaceId=${workspace.id}`"
            >
              在文件夹列表中查看
            </NuxtLink>
          </div>
          <div v-if="!workspace.folders.length" class="admin-empty">
            该工作空间下没有文件夹。
          </div>
          <div v-else class="admin-table-wrap">
            <table class="admin-table">
              <thead>
                <tr>
                  <th scope="col">名称</th>
                  <th scope="col">父文件夹</th>
                  <th scope="col">位置</th>
                  <th scope="col">状态</th>
                  <th scope="col">更新时间</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="folder in workspace.folders" :key="folder.id">
                  <td>
                    <NuxtLink
                      class="admin-link"
                      :to="`/admin/folders?workspaceId=${workspace.id}`"
                    >
                      {{ folder.name }}
                    </NuxtLink>
                  </td>
                  <td class="admin-mono">
                    {{ folder.parentId || "—" }}
                  </td>
                  <td>{{ folder.position }}</td>
                  <td><AdminBadge :value="folder.status" /></td>
                  <td class="admin-table__cell-nowrap">
                    {{ formatDateTime(folder.updatedAt) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="admin-card">
          <div class="admin-card__header">
            <div>
              <h2>画布</h2>
              <p>共 {{ workspace.canvases.length }} 张，包含回收站中的条目。</p>
            </div>
            <NuxtLink
              class="admin-btn small"
              :to="`/admin/canvases?workspaceId=${workspace.id}`"
            >
              在画布列表中查看
            </NuxtLink>
          </div>
          <div v-if="!workspace.canvases.length" class="admin-empty">
            该工作空间下没有画布。
          </div>
          <div v-else class="admin-table-wrap">
            <table class="admin-table">
              <thead>
                <tr>
                  <th scope="col">名称</th>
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
                <tr v-for="canvas in workspace.canvases" :key="canvas.id">
                  <td>
                    <NuxtLink
                      class="admin-link"
                      :to="`/admin/canvases/${canvas.id}`"
                    >
                      {{ canvas.name }}
                    </NuxtLink>
                  </td>
                  <td><AdminBadge :value="canvas.syncMode" /></td>
                  <td><AdminBadge :value="canvas.status" /></td>
                  <td>{{ canvas.revision }}</td>
                  <td class="admin-table__cell-nowrap">
                    {{ formatDateTime(canvas.updatedAt) }}
                  </td>
                  <td class="admin-table__cell-actions">
                    <div class="admin-actions admin-actions--end">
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
                    </div>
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
