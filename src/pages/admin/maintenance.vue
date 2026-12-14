<script setup lang="ts">
import { ref } from "vue";
import type { AdminCleanupReport, AdminOverview } from "#shared/admin";
import AdminShell from "~/components/admin/AdminShell.vue";
import { formatDateTime } from "~/components/admin/format";
import { adminApi } from "~/lib/adminApi";
import { confirmDialog } from "~/lib/dialogs";

const overview = ref<AdminOverview | null>(null);
const overviewError = ref("");
const report = ref<AdminCleanupReport | null>(null);
const cleanupError = ref("");
const cleaning = ref(false);

async function loadOverview() {
  overviewError.value = "";
  try {
    overview.value = await adminApi.overview();
  } catch (cause) {
    overviewError.value =
      cause instanceof Error ? cause.message : "无法读取资源汇总";
  }
}

async function cleanup() {
  if (cleaning.value) return;
  const confirmed = await confirmDialog({
    title: "执行存储清理",
    message:
      "将清理过期的登录会话、限流记录、在线打开会话、到期回收站条目，以及孤立的快照和房间数据。该操作不可撤销。",
    confirmLabel: "立即清理",
    danger: true,
  });

  if (!confirmed) return;
  cleaning.value = true;
  cleanupError.value = "";
  try {
    report.value = await adminApi.maintenance.cleanup();
    await loadOverview();
  } catch (cause) {
    cleanupError.value =
      cause instanceof Error ? cause.message : "存储清理失败，请重试";
  } finally {
    cleaning.value = false;
  }
}
</script>

<template>
  <AdminShell title="存储与清理" @ready="loadOverview">
    <div class="admin-page">
      <section class="admin-card">
        <div class="admin-card__header">
          <div>
            <h2>资源汇总</h2>
            <p>当前站点保留的数据规模，帮助判断清理影响范围。</p>
          </div>
        </div>
        <p v-if="overviewError" class="admin-error" role="alert">
          {{ overviewError }}
          <button type="button" class="admin-link" @click="loadOverview">
            重试
          </button>
        </p>
        <div v-else-if="overview" class="admin-stat-grid">
          <article class="admin-stat">
            <span class="admin-stat__label">用户</span>
            <span class="admin-stat__value">{{ overview.users }}</span>
            <span class="admin-stat__hint">
              活跃会话 {{ overview.activeSessions }}
            </span>
          </article>
          <article class="admin-stat">
            <span class="admin-stat__label">工作空间</span>
            <span class="admin-stat__value">{{ overview.workspaces }}</span>
            <span class="admin-stat__hint">
              回收 {{ overview.recycledWorkspaces }}
            </span>
          </article>
          <article class="admin-stat">
            <span class="admin-stat__label">文件夹</span>
            <span class="admin-stat__value">{{ overview.folders }}</span>
            <span class="admin-stat__hint">
              回收 {{ overview.recycledFolders }}
            </span>
          </article>
          <article class="admin-stat">
            <span class="admin-stat__label">画布</span>
            <span class="admin-stat__value">{{ overview.canvases }}</span>
            <span class="admin-stat__hint">
              回收 {{ overview.recycledCanvases }}
            </span>
          </article>
          <article class="admin-stat">
            <span class="admin-stat__label">协作房间</span>
            <span class="admin-stat__value">
              {{ overview.collaborativeRooms }}
            </span>
            <span class="admin-stat__hint">
              在线打开会话 {{ overview.activeCanvasSessions }}
            </span>
          </article>
          <article class="admin-stat">
            <span class="admin-stat__label">个人素材库</span>
            <span class="admin-stat__value">{{ overview.libraries }}</span>
          </article>
          <article class="admin-stat">
            <span class="admin-stat__label">限流记录</span>
            <span class="admin-stat__value">{{ overview.rateLimits }}</span>
          </article>
          <article class="admin-stat">
            <span class="admin-stat__label">回收站条目</span>
            <span class="admin-stat__value">
              {{ overview.recycleBinTotal }}
            </span>
          </article>
        </div>
        <p v-else class="admin-empty" role="status">正在读取资源汇总…</p>
      </section>

      <section class="admin-card">
        <div class="admin-card__header">
          <div>
            <h2>存储清理</h2>
            <p>
              清理过期会话、限流记录、在线打开会话、到期回收站条目，以及孤立快照与房间数据。
            </p>
          </div>
          <button
            type="button"
            class="admin-btn primary"
            :disabled="cleaning"
            @click="cleanup"
          >
            {{ cleaning ? "正在清理…" : "立即执行存储清理" }}
          </button>
        </div>
        <p v-if="cleanupError" class="admin-error" role="alert">
          {{ cleanupError }}
        </p>
        <template v-if="report">
          <p class="admin-success" role="status">清理已完成。</p>
          <dl class="admin-fields">
            <div class="admin-field-row">
              <dt>清理的过期登录会话</dt>
              <dd>{{ report.expiredSessions }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>清理的过期限流记录</dt>
              <dd>{{ report.expiredRateLimits }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>清理的过期在线打开会话</dt>
              <dd>{{ report.expiredCanvasSessions }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>彻底清理的回收站条目</dt>
              <dd>{{ report.purgedRecycleEntries }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>删除的孤立快照</dt>
              <dd>{{ report.orphanSnapshotsDeleted }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>删除的孤立房间数据</dt>
              <dd>{{ report.roomOrphansDeleted }}</dd>
            </div>
            <div class="admin-field-row">
              <dt>执行时间</dt>
              <dd>{{ formatDateTime(report.ranAt) }}</dd>
            </div>
          </dl>
          <template v-if="report.warnings.length">
            <h3 class="admin-section-title">告警</h3>
            <ul class="admin-cleanup-warnings">
              <li v-for="warning in report.warnings" :key="warning">
                {{ warning }}
              </li>
            </ul>
          </template>
        </template>
        <p v-else class="admin-empty">
          尚未在本页执行清理。执行后会展示逐项清理结果与告警。
        </p>
      </section>
    </div>
  </AdminShell>
</template>

<style scoped>
.admin-cleanup-warnings {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 10px 12px 10px 28px;
  border: 1px solid var(--app-warning-border);
  border-radius: 6px;
  background: var(--app-warning-bg);
  color: var(--app-warning);
  font-size: 12px;
  line-height: 1.7;
}
</style>
