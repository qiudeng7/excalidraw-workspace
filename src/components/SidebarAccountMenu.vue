<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import { useTheme, type ThemePreference } from "~/composables/useTheme";
import QuietIcon from "./QuietIcon.vue";

const props = withDefaults(
  defineProps<{
    name: string;
    email: string;
    locked: boolean;
    role?: "admin" | "user";
    settingsDisabled?: boolean;
  }>(),
  { role: "user", settingsDisabled: false },
);
const emit = defineEmits<{
  logout: [];
  "open-settings": [];
  "open-admin": [];
}>();
const { preference, setPreference } = useTheme();
const themeOptions: {
  value: ThemePreference;
  label: string;
}[] = [
  { value: "light", label: "浅色" },
  { value: "dark", label: "深色" },
  { value: "system", label: "跟随系统" },
];
const displayName = computed(() => props.name.trim() || props.email);
const showEmail = computed(() => !!props.name.trim() && !!props.email);
const initial = computed(
  () => displayName.value.trim().slice(0, 1).toUpperCase() || "?",
);
const MENU_WIDTH = 252;
const VIEWPORT_MARGIN = 8;
const MENU_GAP = 6;
const trigger = ref<HTMLButtonElement>();
const menu = ref<HTMLElement>();
const open = ref(false);
const left = ref(8);
const top = ref<number | null>(null);
const bottom = ref<number | null>(null);
const maxHeight = ref(200);

function menuItems() {
  return Array.from(
    menu.value?.querySelectorAll<HTMLElement>(
      '[role="menuitem"]:not(:disabled), [role="menuitemradio"]:not(:disabled)',
    ) ?? [],
  );
}

const close = (restore = true) => {
  open.value = false;
  if (restore) {
    trigger.value?.focus({ preventScroll: true });
  }
};
const show = async (focusLast = false) => {
  if (props.locked) {
    return;
  }

  const bounds = trigger.value?.getBoundingClientRect();

  if (!bounds) {
    return;
  }

  left.value = Math.max(
    VIEWPORT_MARGIN,
    Math.min(bounds.left, window.innerWidth - MENU_WIDTH - VIEWPORT_MARGIN),
  );
  const spaceAbove = bounds.top - MENU_GAP - VIEWPORT_MARGIN;
  const spaceBelow =
    window.innerHeight - bounds.bottom - MENU_GAP - VIEWPORT_MARGIN;
  const openUp = spaceAbove >= 240 || spaceAbove >= spaceBelow;

  if (openUp) {
    top.value = null;
    bottom.value = window.innerHeight - bounds.top + MENU_GAP;
    maxHeight.value = Math.max(0, spaceAbove);
  } else {
    bottom.value = null;
    top.value = bounds.bottom + MENU_GAP;
    maxHeight.value = Math.max(0, spaceBelow);
  }

  open.value = true;
  await nextTick();
  const items = menuItems();
  const target = focusLast ? items[items.length - 1] : items[0];

  (target ?? menu.value)?.focus({ preventScroll: true });
};
const keyDown = (event: KeyboardEvent) => {
  event.stopPropagation();
  if (["Escape", "Tab"].includes(event.key)) {
    event.preventDefault();
    close();

    return;
  }

  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
    return;
  }

  event.preventDefault();
  const items = menuItems();

  if (!items.length) {
    return;
  }

  const index = items.indexOf(document.activeElement as HTMLElement);
  let next = 0;

  if (event.key === "Home") next = 0;
  else if (event.key === "End") next = items.length - 1;
  else if (event.key === "ArrowDown")
    next = index < 0 ? 0 : (index + 1) % items.length;
  else next = index <= 0 ? items.length - 1 : index - 1;
  items[next]?.focus();
};
const outside = (event: PointerEvent) => {
  const target = event.target as Node;

  if (
    open.value &&
    !trigger.value?.contains(target) &&
    !menu.value?.contains(target)
  ) {
    event.preventDefault();
    close();
  }
};
const logout = () => {
  close();
  emit("logout");
};
const openSettings = () => {
  close();
  emit("open-settings");
};
const openAdmin = () => {
  close();
  emit("open-admin");
};
const reposition = () => {
  if (open.value) {
    close();
  }
};

watch(
  () => props.locked,
  (locked) => {
    if (locked) {
      close(false);
    }
  },
);
onMounted(() => {
  window.document.addEventListener("pointerdown", outside);
  window.addEventListener("resize", reposition);
});
onBeforeUnmount(() => {
  window.document.removeEventListener("pointerdown", outside);
  window.removeEventListener("resize", reposition);
});
</script>

<template>
  <button
    ref="trigger"
    type="button"
    class="account-trigger"
    aria-label="账号菜单"
    aria-haspopup="menu"
    :aria-controls="open ? 'sidebar-account-menu' : undefined"
    :aria-expanded="open"
    :disabled="locked"
    :title="showEmail ? `${displayName}\n${email}` : displayName"
    @click="open ? close() : show()"
    @keydown.down.stop.prevent="show()"
    @keydown.up.stop.prevent="show(true)"
  >
    <span class="avatar" aria-hidden="true">{{ initial }}</span>
    <span class="account-text">
      <span class="account-name">{{ displayName }}</span>
      <span v-if="showEmail" class="account-email">{{ email }}</span>
    </span>
    <QuietIcon class="account-chevron" name="chevron" :size="16" />
  </button>
  <Teleport to="body">
    <div
      v-if="open"
      id="sidebar-account-menu"
      ref="menu"
      class="account-menu"
      role="menu"
      aria-label="账号菜单"
      tabindex="-1"
      :style="{
        left: `${left}px`,
        top: top === null ? undefined : `${top}px`,
        bottom: bottom === null ? undefined : `${bottom}px`,
        maxHeight: `${maxHeight}px`,
      }"
      @keydown="keyDown"
    >
      <div class="account-details">
        <strong>{{ displayName }}</strong
        ><span v-if="showEmail">{{ email }}</span>
      </div>
      <div
        class="theme-setting"
        role="group"
        aria-labelledby="sidebar-account-theme-label"
      >
        <span id="sidebar-account-theme-label" class="theme-label"
          >外观主题</span
        >
        <div class="theme-options">
          <button
            v-for="option in themeOptions"
            :key="option.value"
            type="button"
            class="theme-option"
            role="menuitemradio"
            :aria-checked="preference === option.value"
            :title="option.label"
            @click="setPreference(option.value)"
          >
            <span>{{ option.label }}</span>
            <QuietIcon
              v-if="preference === option.value"
              name="check"
              :size="12"
            />
          </button>
        </div>
      </div>
      <button
        type="button"
        role="menuitem"
        :disabled="settingsDisabled"
        @click="openSettings"
      >
        <QuietIcon name="settings" :size="16" />设置
      </button>
      <button
        v-if="role === 'admin'"
        type="button"
        role="menuitem"
        :disabled="locked"
        @click="openAdmin"
      >
        <QuietIcon name="shield" :size="16" />管理后台
      </button>
      <div class="account-menu-divider" role="separator" />
      <button type="button" role="menuitem" :disabled="locked" @click="logout">
        <QuietIcon name="logout" :size="16" />退出登录
      </button>
    </div>
  </Teleport>
</template>

<style scoped>
.account-trigger {
  display: flex;
  align-items: center;
  gap: 8px;
  box-sizing: border-box;
  width: 100%;
  min-height: 52px;
  padding: 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--app-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    background-color var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out);
}
.account-trigger:hover,
.account-menu > button:not(:disabled):hover,
.account-menu > button:not(:disabled):focus-visible {
  background: var(--app-hover);
}
.account-trigger:focus-visible,
.account-menu button:focus-visible {
  outline: 2px solid var(--app-focus);
  outline-offset: -2px;
}
.avatar {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: 50%;
  background: var(--app-selected);
  color: var(--app-selected-text);
  font-size: 12px;
  font-weight: 600;
}
.account-text {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  justify-content: center;
  line-height: 1.3;
}
.account-name,
.account-email {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.account-name {
  font-size: 14px;
  font-weight: 500;
  line-height: 20px;
}
.account-email {
  color: var(--app-muted);
  font-size: 12px;
  line-height: 18px;
}
.account-chevron {
  flex: none;
  transform: rotate(-90deg);
  color: var(--app-muted);
}
.account-menu {
  position: fixed;
  z-index: 1000;
  box-sizing: border-box;
  width: 252px;
  max-width: calc(100vw - 16px);
  overflow: auto;
  overscroll-behavior: contain;
  padding: 4px;
  border: 1px solid var(--app-border);
  border-radius: var(--radius-lg);
  background: var(--app-overlay);
  color: var(--app-text);
  box-shadow: var(--shadow-md);
  outline: none;
  transform-origin: bottom left;
  animation: ui-fade-in var(--duration-normal) var(--ease-out);
}
.account-details {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px;
  overflow-wrap: anywhere;
  line-height: 1.4;
}
.account-details strong {
  font-size: 14px;
  font-weight: 500;
}
.account-details span {
  color: var(--app-muted);
  font-size: 12px;
}
.account-menu button {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  width: 100%;
  padding: 6px 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--app-text);
  font: inherit;
  font-size: 14px;
  line-height: 20px;
  text-align: left;
  cursor: pointer;
  transition:
    background-color var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out);
}
.account-menu button:disabled {
  background: var(--app-disabled-bg);
  color: var(--app-disabled-fg);
  cursor: default;
}
.theme-setting {
  padding: 4px 4px 2px;
}
.theme-label {
  display: block;
  padding: 4px 4px 8px;
  color: var(--app-muted);
  font-size: 12px;
  line-height: 18px;
}
.theme-options {
  display: flex;
  gap: 4px;
}
.account-menu .theme-option {
  flex: 1;
  justify-content: center;
  gap: 2px;
  width: auto;
  min-height: 32px;
  padding: 6px 4px;
  border: 1px solid var(--app-border);
  border-radius: var(--radius-sm);
  background: var(--app-control);
  color: var(--app-muted);
  font-size: 12px;
  line-height: 18px;
  transition:
    background-color var(--duration-fast) var(--ease-out),
    border-color var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out);
}
.account-menu .theme-option > span {
  white-space: nowrap;
}
.account-menu .theme-option:hover {
  background: var(--app-hover);
  border-color: var(--app-outline);
  color: var(--app-text);
}
.account-menu .theme-option[aria-checked="true"] {
  background: var(--app-selected);
  border-color: transparent;
  color: var(--app-selected-text);
  font-weight: 600;
}
.account-menu .theme-option[aria-checked="true"]:hover,
.account-menu .theme-option[aria-checked="true"]:focus-visible {
  background: var(--app-selected);
}
.account-menu-divider {
  height: 1px;
  margin: 4px;
  background: var(--app-border);
}
@media (pointer: coarse) {
  .account-menu .theme-option {
    min-height: 40px;
  }
}
</style>
