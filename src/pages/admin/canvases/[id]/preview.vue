<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import type { AdminCanvasPreview } from "#shared/admin";
import type { User } from "#shared/contracts";
import AdminBadge from "~/components/admin/AdminBadge.vue";
import AdminCanvasPreviewView from "~/components/admin/AdminCanvasPreview.client.vue";
import AdminCopyCanvasDialog from "~/components/admin/AdminCopyCanvasDialog.vue";
import ThemeSwitcher from "~/components/ThemeSwitcher.vue";
import { accountApi } from "~/lib/accountApi";
import { adminApi } from "~/lib/adminApi";

const route = useRoute();
const canvasId = computed(() => String(route.params.id));
const session = ref<User | null>(null);
const checking = ref(true);
const authError = ref("");
const preview = ref<AdminCanvasPreview | null>(null);
const loading = ref(true);
const error = ref("");

const allowed = computed(() => session.value?.role === "admin");

async function loadPreview() {
  loading.value = true;
  error.value = "";
  preview.value = null;
  try {
    preview.value = await adminApi.canvases.preview(canvasId.value);
  } catch (cause) {
    error.value =
      cause instanceof Error ? cause.message : "无法读取画布预览，请重试";
  } finally {
    loading.value = false;
  }
}

async function boot() {
  checking.value = true;
  authError.value = "";
  try {
    session.value = await accountApi.session();
  } catch (cause) {
    session.value = null;
    authError.value =
      cause instanceof Error ? cause.message : "无法确认登录状态，请重试";
  } finally {
    checking.value = false;
  }

  if (!authError.value && allowed.value) await loadPreview();
}

onMounted(boot);
</script>

<template>
  <div v-if="checking" class="admin-preview-gate">
    <p class="admin-preview-gate__loading" role="status">正在确认管理员身份…</p>
  </div>
  <div v-else-if="!allowed" class="admin-preview-gate">
    <div class="admin-preview-gate__panel">
      <h1>
        {{
          authError
            ? "无法确认登录状态"
            : session
              ? "无权访问画布预览"
              : "需要管理员登录"
        }}
      </h1>
      <p v-if="authError" role="alert">{{ authError }}</p>
      <p v-else-if="session">
        当前账户 {{ session.email }} 不是管理员，无法查看画布预览。
      </p>
      <p v-else>画布只读预览仅对管理员开放，请先登录管理员账户。</p>
      <div class="admin-preview-gate__actions">
        <button
          v-if="authError"
          type="button"
          class="admin-preview-btn"
          @click="boot"
        >
          重试
        </button>
        <NuxtLink class="admin-preview-btn primary" to="/">
          返回画布空间
        </NuxtLink>
      </div>
    </div>
  </div>
  <div v-else class="admin-preview-page">
    <header class="admin-preview-topbar">
      <div class="admin-preview-topbar__leading">
        <NuxtLink class="admin-preview-btn" :to="`/admin/canvases/${canvasId}`">
          返回画布详情
        </NuxtLink>
        <div class="admin-preview-topbar__heading">
          <h1>{{ preview?.canvas.name || "画布只读预览" }}</h1>
          <div v-if="preview" class="admin-preview-meta">
            <span>
              所有者
              <NuxtLink :to="`/admin/users/${preview.canvas.userId}`">
                {{ preview.canvas.ownerName || preview.canvas.ownerEmail }}
              </NuxtLink>
            </span>
            <span>
              空间
              <NuxtLink :to="`/admin/workspaces/${preview.canvas.workspaceId}`">
                {{ preview.canvas.workspaceName }}
              </NuxtLink>
            </span>
            <AdminBadge :value="preview.canvas.syncMode" />
            <AdminBadge :value="preview.canvas.status" />
          </div>
        </div>
      </div>
      <div class="admin-preview-topbar__actions">
        <ThemeSwitcher />
        <AdminCopyCanvasDialog
          v-if="preview"
          :canvas-id="preview.canvas.id"
          :canvas-name="preview.canvas.name"
        />
      </div>
    </header>
    <div class="admin-preview-body">
      <p v-if="loading" class="admin-preview-body__status" role="status">
        正在读取画布预览…
      </p>
      <div v-else-if="error" class="admin-preview-body__status" role="alert">
        <p>{{ error }}</p>
        <button type="button" class="admin-preview-btn" @click="loadPreview">
          重试
        </button>
      </div>
      <AdminCanvasPreviewView v-else-if="preview" :scene="preview.scene" />
    </div>
  </div>
</template>

<style scoped>
.admin-preview-gate,
.admin-preview-page {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  height: 100%;
  background: var(--app-bg);
  color: var(--app-text);
  font-size: 13px;
}
.admin-preview-gate {
  align-items: center;
  justify-content: center;
  padding: 32px 20px;
}
.admin-preview-gate__loading {
  margin: 0;
  color: var(--app-muted);
}
.admin-preview-gate__panel {
  width: min(440px, 100%);
  padding: 30px;
  border: 1px solid var(--app-border);
  border-radius: 12px;
  background: var(--app-surface);
  box-shadow: 0 12px 40px var(--app-shadow);
}
.admin-preview-gate__panel h1 {
  margin: 0 0 10px;
  font-size: 18px;
  font-weight: 600;
}
.admin-preview-gate__panel p {
  margin: 0;
  color: var(--app-muted);
  line-height: 1.8;
}
.admin-preview-gate__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 20px;
}
.admin-preview-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  padding: 10px 18px;
  border-bottom: 1px solid var(--app-border);
  background: var(--app-surface);
}
.admin-preview-topbar__leading {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}
.admin-preview-topbar__heading {
  min-width: 0;
}
.admin-preview-topbar__heading h1 {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.admin-preview-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 4px;
  color: var(--app-muted);
  font-size: 11px;
}
.admin-preview-meta a {
  color: var(--app-text);
  text-underline-offset: 2px;
}
.admin-preview-topbar__actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.admin-preview-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  min-height: 30px;
  padding: 0 10px;
  border: 1px solid var(--app-border);
  border-radius: 6px;
  background: var(--app-surface);
  color: var(--app-text);
  font: inherit;
  font-size: 12px;
  text-decoration: none;
  white-space: nowrap;
  cursor: pointer;
}
.admin-preview-btn:hover {
  border-color: var(--app-border-strong);
  background: var(--app-hover);
}
.admin-preview-btn.primary {
  border-color: transparent;
  background: var(--app-accent);
  color: var(--app-on-accent);
}
.admin-preview-btn.primary:hover {
  background: var(--app-accent-hover);
}
.admin-preview-body {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
.admin-preview-body__status {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  height: 100%;
  margin: 0;
  padding: 24px;
  color: var(--app-muted);
  text-align: center;
}
.admin-preview-body__status p {
  margin: 0;
}
@media (max-width: 720px) {
  .admin-preview-topbar {
    padding: 10px 12px;
  }
  .admin-preview-topbar__leading {
    flex-wrap: wrap;
  }
}
</style>
