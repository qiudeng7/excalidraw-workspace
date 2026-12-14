<script setup lang="ts">
import { computed } from "vue";

const props = withDefaults(defineProps<{ name: string; size?: number }>(), {
  size: 18,
});
const paths: Record<string, string> = {
  users:
    "M9 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM3 21v-4a6 6 0 0 1 12 0v4M16 3a3 3 0 0 1 0 6M18 12a5 5 0 0 1 3 5v4",
  link: "m10 13 4-4M8 16l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M13 8l1-1a4 4 0 1 1 6 6l-4 4a4 4 0 0 1-6 0",
  copy: "M9 8h12v13H9ZM5 16H3V3h12v2",
  lock: "M5 10h14v11H5ZM8 10V6a4 4 0 0 1 8 0v4M12 14v3",
  refresh: "M20 7v5h-5M4 17v-5h5M6 6a8 8 0 0 1 14 6M18 18a8 8 0 0 1-14-6",
  chevron: "m9 5 7 7-7 7",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5",
  moon: "M20.5 13A8.5 8.5 0 0 1 11 3.5 8.5 8.5 0 1 0 20.5 13Z",
  monitor: "M3 4h18v13H3ZM8 21h8M12 17v4",
  panel:
    "M9 3v18M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z",
  plus: "M12 5v14M5 12h14",
  pin: "m16 3 5 5-4 1-3 4v4l-7-7h4l4-3ZM9 15l-6 6",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  canvas: "M5 3h10l4 4v14H5ZM14 3v5h5M8 13h8M8 17h5",
  edit: "m15 4 5 5M4 20l1-5L16 4a2 2 0 0 1 4 4L9 19Z",
  trash: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7",
  logout: "M9 4H4v16h5M10 12h11m-4-4 4 4-4 4",
  check: "m5 12 4 4L19 6",
  arrow: "M5 12h14m-5-5 5 5-5 5",
  close: "m6 6 12 12M6 18 18 6",
  settings: "M4 7h6m4 0h6M4 17h10m4 0h2M10 4v6M14 14v6",
  user: "M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4 21v-2a8 8 0 0 1 16 0v2",
  server: "M4 3h16v7H4ZM4 14h16v7H4ZM7 6.5h.01M7 17.5h.01M11 6.5h6M11 17.5h6",
  history: "M3 11a9 9 0 1 1 2.6 7M3 4v7h7M12 7v5l3 2",
  folder: "M3 5h7l2 3h9v12H3Z",
  cloud:
    "M7 18H6a4 4 0 1 1 .5-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1 0 9h-1M12 12v8m-3-3 3 3 3-3",
  shield: "M12 3 4 6v6c0 5 3.5 8.5 8 10 4.5-1.5 8-5 8-10V6l-8-3Z",
  eye: "M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Zm10-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
  download: "M12 3v12m0 0-4-4m4 4 4-4M4 17v3h16v-3",
  layers: "m12 3 9 4.5-9 4.5-9-4.5L12 3Zm-9 9 9 4.5 9-4.5M3 16.5 12 21l9-4.5",
  clock: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  key: "M15 7a4 4 0 1 1-3.8 5.2L4 19v2h3v-2h2v-2h2l1.8-1.8A4 4 0 0 1 15 7Z",
  database:
    "M4 6c0 1.7 3.6 3 8 3s8-1.3 8-3-3.6-3-8-3-8 1.3-8 3Zm0 0v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6m-16 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6",
  search: "m21 21-4.35-4.35M11 19a8 8 0 1 1 0-16 8 8 0 0 1 0 16Z",
  back: "M19 12H5m5 5-5-5 5-5",
  restore: "M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5",
};
const path = computed(() => paths[props.name] ?? paths.canvas);
</script>
<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.65"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path :d="path" />
  </svg>
</template>
