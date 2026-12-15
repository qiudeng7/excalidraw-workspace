<script setup lang="ts">
withDefaults(defineProps<{ size?: number }>(), { size: 24 });
</script>
<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 64 64"
    aria-hidden="true"
    class="brand-mark"
  >
    <rect width="64" height="64" rx="14" fill="var(--app-brand)" />
    <path
      d="M16 44 C 24 20, 34 48, 48 26"
      fill="none"
      stroke="var(--app-brand-fg)"
      stroke-width="7"
      stroke-linecap="round"
    />
    <circle cx="48" cy="26" r="5.5" fill="var(--app-brand-fg)" opacity="0.55" />
  </svg>
</template>
