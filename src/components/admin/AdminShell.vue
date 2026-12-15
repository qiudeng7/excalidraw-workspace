<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import type { User } from "#shared/contracts";
import QuietIcon from "~/components/QuietIcon.vue";
import ThemeSwitcher from "~/components/ThemeSwitcher.vue";
import { accountApi } from "~/lib/accountApi";
import "~/components/admin/admin.css";

defineProps<{ title: string }>();

const emit = defineEmits<{ ready: [user: User] }>();

interface NavItem {
  to: string;
  label: string;
  icon: string;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const groups: NavGroup[] = [
  {
    title: "账户与访问",
    items: [
      { to: "/admin/users", label: "用户", icon: "users" },
      { to: "/admin/sessions", label: "登录会话", icon: "key" },
      { to: "/admin/rate-limits", label: "限流记录", icon: "clock" },
      { to: "/admin/settings", label: "站点与登录配置", icon: "settings" },
    ],
  },
  {
    title: "内容与目录",
    items: [
      { to: "/admin/workspaces", label: "工作空间", icon: "layers" },
      { to: "/admin/folders", label: "文件夹", icon: "folder" },
      { to: "/admin/canvases", label: "画布", icon: "canvas" },
      { to: "/admin/libraries", label: "个人素材库", icon: "database" },
    ],
  },
  {
    title: "协作与分享",
    items: [
      { to: "/admin/rooms", label: "协作房间", icon: "link" },
      { to: "/admin/canvas-sessions", label: "在线打开会话", icon: "cloud" },
    ],
  },
  {
    title: "回收站与运维",
    items: [
      { to: "/admin/recycle-bin", label: "全站回收站", icon: "trash" },
      { to: "/admin/maintenance", label: "存储与清理", icon: "server" },
    ],
  },
];
const route = useRoute();
const session = ref<User | null>(null);
const checking = ref(true);
const authError = ref("");
const drawerOpen = ref(false);
const isAdmin = computed(() => session.value?.role === "admin");
const menuToggle = ref<HTMLButtonElement>();
const sidebar = ref<HTMLElement>();

function isActive(item: NavItem) {
  if (item.to === "/admin") return route.path === "/admin";

  return route.path === item.to || route.path.startsWith(`${item.to}/`);
}

function drawerFocusable() {
  return Array.from(
    sidebar.value?.querySelectorAll<HTMLElement>(
      'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
    ) ?? [],
  ).filter((element) => element.getClientRects().length > 0);
}

function openDrawer() {
  drawerOpen.value = true;
  void nextTick(() => {
    const first = drawerFocusable()[0];

    (first ?? sidebar.value)?.focus({ preventScroll: true });
  });
}

function closeDrawer(restoreFocus = true) {
  drawerOpen.value = false;
  if (!restoreFocus) return;
  void nextTick(() => menuToggle.value?.focus({ preventScroll: true }));
}

function handleDrawerKey(event: KeyboardEvent) {
  if (!drawerOpen.value) return;
  if (event.key === "Escape") {
    if (event.defaultPrevented || document.querySelector("dialog[open]"))
      return;
    event.preventDefault();
    event.stopPropagation();
    closeDrawer();

    return;
  }

  if (event.key !== "Tab") return;
  const items = drawerFocusable();

  if (!items.length) {
    event.preventDefault();

    return;
  }

  const first = items[0]!;
  const last = items[items.length - 1]!;
  const active = document.activeElement as HTMLElement | null;

  if (!active || !sidebar.value?.contains(active)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  } else if (event.shiftKey && active === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}

async function checkSession() {
  checking.value = true;
  authError.value = "";
  try {
    session.value = await accountApi.session();
    if (session.value?.role === "admin") emit("ready", session.value);
  } catch (cause) {
    session.value = null;
    authError.value =
      cause instanceof Error ? cause.message : "无法读取登录状态，请重试";
  } finally {
    checking.value = false;
  }
}

watch(
  () => route.fullPath,
  () => {
    closeDrawer(false);
  },
);
onMounted(checkSession);
</script>

<template>
  <div v-if="checking" class="admin-gate">
    <p class="admin-gate__loading" role="status">正在确认管理员身份…</p>
  </div>
  <div v-else-if="!isAdmin" class="admin-gate">
    <div class="admin-gate__panel">
      <span class="admin-gate__icon" aria-hidden="true">
        <QuietIcon name="shield" :size="22" />
      </span>
      <h1>
        {{
          authError
            ? "无法确认登录状态"
            : session
              ? "无权访问管理后台"
              : "需要管理员登录"
        }}
      </h1>
      <p v-if="authError" role="alert">{{ authError }}</p>
      <p v-else-if="session">
        当前账户 {{ session.email }} 不是管理员，无法使用管理后台。
      </p>
      <p v-else>管理后台仅对管理员开放，请先返回画布空间登录管理员账户。</p>
      <div class="admin-gate__actions">
        <button
          v-if="authError"
          type="button"
          class="admin-btn"
          @click="checkSession"
        >
          重试
        </button>
        <NuxtLink class="admin-btn primary" to="/"> 返回画布空间 </NuxtLink>
      </div>
    </div>
  </div>
  <div v-else class="admin-shell">
    <button
      v-if="drawerOpen"
      type="button"
      class="admin-scrim"
      aria-label="关闭管理导航"
      @click="closeDrawer()"
    />
    <aside
      id="admin-sidebar"
      ref="sidebar"
      class="admin-sidebar"
      :class="{ 'admin-sidebar--open': drawerOpen }"
      aria-label="管理导航"
      tabindex="-1"
      @keydown="handleDrawerKey"
    >
      <button
        type="button"
        class="admin-sidebar__close"
        aria-label="收起管理导航"
        @click="closeDrawer()"
      >
        <QuietIcon name="close" :size="16" />
      </button>
      <NuxtLink class="admin-brand" to="/admin">
        <span class="admin-brand__mark" aria-hidden="true">A</span>
        <span class="admin-brand__text">
          <strong>Excalidraw</strong>
          <small>站点管理后台</small>
        </span>
      </NuxtLink>
      <nav class="admin-nav" aria-label="管理后台导航">
        <NuxtLink
          class="admin-nav__item"
          :class="{ 'router-link-exact-active': route.path === '/admin' }"
          to="/admin"
        >
          <QuietIcon name="history" :size="15" />
          <span>概览</span>
        </NuxtLink>
        <div
          v-for="group in groups"
          :key="group.title"
          class="admin-nav__group"
        >
          <p class="admin-nav__title">{{ group.title }}</p>
          <NuxtLink
            v-for="item in group.items"
            :key="item.to"
            class="admin-nav__item"
            :class="{ 'router-link-exact-active': isActive(item) }"
            :to="item.to"
          >
            <QuietIcon :name="item.icon" :size="15" />
            <span>{{ item.label }}</span>
          </NuxtLink>
        </div>
      </nav>
    </aside>
    <div class="admin-main-column" :inert="drawerOpen">
      <header class="admin-topbar">
        <div class="admin-topbar__leading">
          <button
            ref="menuToggle"
            type="button"
            class="admin-menu-toggle"
            aria-label="打开管理导航"
            aria-controls="admin-sidebar"
            :aria-expanded="drawerOpen"
            @click="openDrawer()"
          >
            <QuietIcon name="panel" :size="17" />
          </button>
          <div class="admin-topbar__heading">
            <div class="admin-breadcrumb" aria-label="面包屑">
              <slot name="breadcrumb">
                <NuxtLink to="/admin">管理后台</NuxtLink>
                <span aria-hidden="true">/</span>
                <span>{{ title }}</span>
              </slot>
            </div>
          </div>
        </div>
        <div class="admin-topbar__actions">
          <ThemeSwitcher />
          <span class="admin-topbar__user">
            <QuietIcon name="user" :size="14" />
            <span>{{ session?.name }}</span>
          </span>
          <NuxtLink class="admin-btn small" to="/">
            <QuietIcon name="back" :size="13" />
            返回画布空间
          </NuxtLink>
        </div>
      </header>
      <main class="admin-content">
        <div class="admin-content__inner">
          <h1 class="admin-content__title">{{ title }}</h1>
          <slot />
        </div>
      </main>
    </div>
  </div>
</template>
