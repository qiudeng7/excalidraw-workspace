<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import type { AdminCanvasDetail } from "#shared/admin";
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
const canvasId = computed(() => String(route.params.id));
const isPreview = computed(() => route.path.endsWith("/preview"));
const canvas = ref<AdminCanvasDetail | null>(null);
const loading = ref(true);
const acting = ref(false);
const error = ref("");
const notice = ref("");

async function load() {
  if (isPreview.value) return;

  loading.value = true;
  error.value = "";
  try {
    canvas.value = await adminApi.canvases.get(canvasId.value);
  } catch (cause) {
    error.value = actionError(cause, "无法读取画布详情，请重试");
  } finally {
    loading.value = false;
  }
}

async function rename() {
  if (acting.value || !canvas.value) return;
  const name = await promptResourceName("画布", canvas.value.name);

  if (name === null) return;
  if (!name.trim()) {
    error.value = "名称不能为空。";

    return;
  }

  acting.value = true;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.canvases.rename(canvasId.value, name.trim());
    notice.value = `已重命名画布为“${name.trim()}”。`;
    await load();
  } catch (cause) {
    error.value = actionError(cause, "重命名失败，请重试");
  } finally {
    acting.value = false;
  }
}

async function recycle() {
  if (acting.value || !canvas.value) return;
  if (!(await confirmRecycle("画布", canvas.value.name))) return;
  acting.value = true;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.canvases.recycle(canvasId.value);
    notice.value = "已将画布移入回收站。";
    await load();
  } catch (cause) {
    error.value = actionError(cause, "移入回收站失败，请重试");
  } finally {
    acting.value = false;
  }
}

async function restore() {
  if (acting.value || !canvas.value) return;
  acting.value = true;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.canvases.restore(canvasId.value);
    notice.value = "已恢复画布。";
    await load();
  } catch (cause) {
    error.value = actionError(cause, "恢复画布失败，请重试");
  } finally {
    acting.value = false;
  }
}

async function purge() {
  if (acting.value || !canvas.value) return;
  if (!(await confirmPurge("画布", canvas.value.name))) return;
  acting.value = true;
  error.value = "";
  notice.value = "";
  try {
    await adminApi.canvases.purge(canvasId.value);
    await router.push("/admin/canvases");
  } catch (cause) {
    error.value = actionError(cause, "彻底删除失败，请重试");
  } finally {
    acting.value = false;
  }
}

const ready = ref(false);

function onReady() {
  ready.value = true;
  if (!isPreview.value) void load();
}

watch([canvasId, isPreview], ([, preview]) => {
  if (ready.value && !preview) void load();
});
</script>

<template>
  <NuxtPage v-if="isPreview" />
  <AdminShell v-else :title="canvas?.name || '画布详情'" @ready="onReady">
    <template #breadcrumb>
      <NuxtLink to="/admin">管理后台</NuxtLink>
      <span aria-hidden="true">/</span>
      <NuxtLink to="/admin/canvases">画布</NuxtLink>
      <span aria-hidden="true">/</span>
      <span>{{ canvas?.name || canvasId }}</span>
    </template>
    <div class="admin-page">
      <p v-if="notice" class="admin-success" role="status">{{ notice }}</p>
      <p v-if="error" class="admin-error" role="alert">
        {{ error }}
        <button type="button" class="admin-link" @click="load">重试</button>
      </p>
      <p v-if="loading" class="admin-card admin-empty" role="status">
        正在读取画布详情…
      </p>
      <template v-else-if="canvas">
        <section class="admin-card">
          <div class="admin-card__header">
            <div>
              <h2>画布信息与操作</h2>
              <p>{{ canvas.name }}</p>
            </div>
            <div class="admin-actions">
              <NuxtLink
                class="admin-btn"
                :to="`/admin/canvases/${canvas.id}/preview`"
              >
                只读预览画布
              </NuxtLink>
              <AdminCopyCanvasDialog
                :canvas-id="canvas.id"
                :canvas-name="canvas.name"
              />
              <button
                type="button"
                class="admin-btn"
                :disabled="acting || canvas.status === 'purging'"
                @click="rename"
              >
                改名
              </button>
              <button
                v-if="canvas.status === 'active'"
                type="button"
                class="admin-btn danger"
                :disabled="acting"
                @click="recycle"
              >
                移入回收站
              </button>
              <button
                v-if="canvas.status === 'recycled'"
                type="button"
                class="admin-btn"
                :disabled="acting"
                @click="restore"
              >
                恢复
              </button>
              <button
                v-if="canvas.status !== 'purging'"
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
              <dt>画布 ID</dt>
              <dd class="admin-mono">{{ canvas.id }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>名称</dt>
              <dd>{{ canvas.name }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>所有者</dt>
              <dd>
                <NuxtLink
                  class="admin-link"
                  :to="`/admin/users/${canvas.userId}`"
                >
                  {{ canvas.ownerName || canvas.ownerEmail }}
                </NuxtLink>
                <span class="admin-subtle"> （{{ canvas.ownerEmail }}） </span>
              </dd>
            </div>
            <div class="admin-field-row">
              <dt>工作空间</dt>
              <dd>
                <NuxtLink
                  class="admin-link"
                  :to="`/admin/workspaces/${canvas.workspaceId}`"
                >
                  {{ canvas.workspaceName }}
                </NuxtLink>
              </dd>
            </div>
            <div class="admin-field-row">
              <dt>父文件夹 ID</dt>
              <dd class="admin-mono">{{ canvas.parentId || "—" }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>同步模式</dt>
              <dd><AdminBadge :value="canvas.syncMode" /></dd>
            </div>
            <div class="admin-field-row">
              <dt>状态</dt>
              <dd>
                <AdminBadge :value="canvas.status" />
                <span v-if="canvas.deletedAt" class="admin-subtle">
                  删除于 {{ formatDateTime(canvas.deletedAt) }}
                </span>
              </dd>
            </div>
            <div class="admin-field-row">
              <dt>Revision</dt>
              <dd>{{ canvas.revision }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>快照键</dt>
              <dd class="admin-mono">{{ canvas.objectKey || "—" }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>房间 epoch</dt>
              <dd class="admin-mono">{{ canvas.roomEpoch || "—" }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>迁移 epoch</dt>
              <dd class="admin-mono">{{ canvas.migrationEpoch || "—" }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>回收 revision</dt>
              <dd>{{ canvas.recycleRevision }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>回收待处理</dt>
              <dd>{{ canvas.recyclePending ? "是" : "否" }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>已置顶</dt>
              <dd>{{ canvas.pinned ? "是" : "否" }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>创建时间</dt>
              <dd>{{ formatDateTime(canvas.createdAt) }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>更新时间</dt>
              <dd>{{ formatDateTime(canvas.updatedAt) }}</dd>
            </div>
          </dl>
        </section>

        <section class="admin-card">
          <div class="admin-card__header">
            <div>
              <h2>协作房间摘要</h2>
              <p>房间数据用于实时协作，包含成员、分享链接、固定版本与图片。</p>
            </div>
            <div class="admin-actions">
              <NuxtLink
                v-if="canvas.hasRoom"
                class="admin-btn small"
                :to="`/admin/rooms/${canvas.id}`"
              >
                查看协作房间
              </NuxtLink>
            </div>
          </div>
          <template v-if="canvas.hasRoom && canvas.roomSummary">
            <dl class="admin-fields">
              <div class="admin-field-row">
                <dt>Epoch</dt>
                <dd class="admin-mono">{{ canvas.roomSummary.epoch }}</dd>
              </div>
              <div class="admin-field-row">
                <dt>Seq</dt>
                <dd>{{ canvas.roomSummary.seq }}</dd>
              </div>
              <div class="admin-field-row">
                <dt>成员 / 分享链接</dt>
                <dd>
                  {{ canvas.roomSummary.memberCount }} 个成员，{{
                    canvas.roomSummary.linkCount
                  }}
                  条分享链接
                </dd>
              </div>
              <div class="admin-field-row">
                <dt>固定版本 / 图片文件</dt>
                <dd>
                  {{ canvas.roomSummary.versionCount }} 个版本，{{
                    canvas.roomSummary.fileCount
                  }}
                  个文件
                </dd>
              </div>
              <div class="admin-field-row">
                <dt>房间状态</dt>
                <dd>
                  <AdminBadge
                    :value="canvas.roomSummary.deleted ? 'deleted' : 'active'"
                  />
                  <span
                    v-if="canvas.roomSummary.recycledAt"
                    class="admin-subtle"
                  >
                    回收于 {{ formatDateTime(canvas.roomSummary.recycledAt) }}
                  </span>
                </dd>
              </div>
            </dl>
          </template>
          <p v-else class="admin-empty">该画布没有协作房间。</p>
        </section>
      </template>
    </div>
  </AdminShell>
</template>
