<script setup lang="ts">
import { computed, ref } from "vue";
import type { AdminOverview } from "#shared/admin";
import AdminShell from "~/components/admin/AdminShell.vue";
import { adminApi } from "~/lib/adminApi";

interface QuickLink {
  to: string;
  label: string;
  count: string;
}

interface QuickGroup {
  title: string;
  links: QuickLink[];
}

const overview = ref<AdminOverview | null>(null);
const loading = ref(true);
const error = ref("");

const quickGroups = computed<QuickGroup[]>(() => {
  const data = overview.value;

  if (!data) return [];

  return [
    {
      title: "账户与访问",
      links: [
        { to: "/admin/users", label: "用户", count: String(data.users) },
        {
          to: "/admin/sessions",
          label: "登录会话",
          count: `${data.activeSessions} 活跃`,
        },
        {
          to: "/admin/rate-limits",
          label: "限流记录",
          count: String(data.rateLimits),
        },
        {
          to: "/admin/settings",
          label: "身份源",
          count: `${data.enabledOidcProviders} / ${data.oidcProviders} 启用`,
        },
        {
          to: "/admin/settings",
          label: "开放注册",
          count: data.registrationEnabled ? "已开启" : "已关闭",
        },
      ],
    },
    {
      title: "内容与目录",
      links: [
        {
          to: "/admin/workspaces",
          label: "工作空间",
          count: `${data.workspaces}（回收 ${data.recycledWorkspaces}）`,
        },
        {
          to: "/admin/folders",
          label: "文件夹",
          count: `${data.folders}（回收 ${data.recycledFolders}）`,
        },
        {
          to: "/admin/canvases",
          label: "画布",
          count: `${data.canvases}（回收 ${data.recycledCanvases}）`,
        },
        {
          to: "/admin/libraries",
          label: "个人素材库",
          count: String(data.libraries),
        },
      ],
    },
    {
      title: "协作与分享",
      links: [
        {
          to: "/admin/rooms",
          label: "协作房间",
          count: String(data.collaborativeRooms),
        },
        {
          to: "/admin/canvas-sessions",
          label: "在线打开会话",
          count: String(data.activeCanvasSessions),
        },
      ],
    },
    {
      title: "回收站与运维",
      links: [
        {
          to: "/admin/recycle-bin",
          label: "全站回收站",
          count: `${data.recycleBinTotal} 条`,
        },
        {
          to: "/admin/maintenance",
          label: "存储与清理",
          count: "清理过期数据",
        },
      ],
    },
  ];
});

async function load() {
  loading.value = true;
  error.value = "";
  try {
    overview.value = await adminApi.overview();
  } catch (cause) {
    error.value =
      cause instanceof Error ? cause.message : "无法读取站点概览，请重试";
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <AdminShell title="概览" @ready="load">
    <div class="admin-page">
      <p v-if="loading" class="admin-card admin-empty" role="status">
        正在读取站点概览…
      </p>
      <div v-else-if="error" class="admin-error" role="alert">
        {{ error }}
        <button type="button" class="admin-link" @click="load">重试</button>
      </div>
      <template v-else-if="overview">
        <div v-if="overview.recycleBinTotal > 0" class="admin-warning">
          回收站有 {{ overview.recycleBinTotal }} 个条目等待清理（工作空间
          {{ overview.recycledWorkspaces }}、文件夹
          {{ overview.recycledFolders }}、画布
          {{ overview.recycledCanvases }}）。
          <NuxtLink class="admin-link" to="/admin/recycle-bin">
            前往回收站
          </NuxtLink>
        </div>
        <div class="admin-stat-grid">
          <article class="admin-stat">
            <span class="admin-stat__label">用户总数</span>
            <span class="admin-stat__value">{{ overview.users }}</span>
            <span class="admin-stat__hint">
              活跃登录会话 {{ overview.activeSessions }} 个
            </span>
          </article>
          <article class="admin-stat">
            <span class="admin-stat__label">画布总数</span>
            <span class="admin-stat__value">{{ overview.canvases }}</span>
            <span class="admin-stat__hint">
              回收站中另有 {{ overview.recycledCanvases }} 个
            </span>
          </article>
          <article class="admin-stat">
            <span class="admin-stat__label">协作房间</span>
            <span class="admin-stat__value">
              {{ overview.collaborativeRooms }}
            </span>
            <span class="admin-stat__hint">
              在线打开会话 {{ overview.activeCanvasSessions }} 个
            </span>
          </article>
          <article class="admin-stat">
            <span class="admin-stat__label">回收站条目</span>
            <span class="admin-stat__value">
              {{ overview.recycleBinTotal }}
            </span>
            <span class="admin-stat__hint">
              工作空间 {{ overview.recycledWorkspaces }} · 文件夹
              {{ overview.recycledFolders }} · 画布
              {{ overview.recycledCanvases }}
            </span>
          </article>
        </div>
        <div class="admin-quick-grid">
          <section
            v-for="group in quickGroups"
            :key="group.title"
            class="admin-quick-card"
          >
            <h2>{{ group.title }}</h2>
            <div class="admin-quick-card__links">
              <NuxtLink
                v-for="link in group.links"
                :key="`${link.to}-${link.label}`"
                class="admin-quick-link"
                :to="link.to"
              >
                <span>{{ link.label }}</span>
                <span>{{ link.count }}</span>
              </NuxtLink>
            </div>
          </section>
        </div>
      </template>
    </div>
  </AdminShell>
</template>
