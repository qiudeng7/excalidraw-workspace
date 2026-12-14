import { confirmDialog, promptDialog } from "~/lib/dialogs";

export function actionError(cause: unknown, fallback: string): string {
  return cause instanceof Error ? cause.message : fallback;
}

export function promptResourceName(
  kindLabel: string,
  currentName: string,
): Promise<string | null> {
  return promptDialog({
    title: `重命名${kindLabel}`,
    label: "名称",
    initialValue: currentName,
    confirmLabel: "保存",
  });
}

export function confirmRecycle(
  kindLabel: string,
  name: string,
): Promise<boolean> {
  return confirmDialog({
    title: "移入回收站",
    message: `确定将${kindLabel}“${name}”移入回收站？之后可以在回收站中恢复。`,
    confirmLabel: "移入回收站",
    danger: true,
  });
}

export function confirmPurge(
  kindLabel: string,
  name: string,
): Promise<boolean> {
  return confirmDialog({
    title: `彻底删除${kindLabel}`,
    message: `确定彻底删除${kindLabel}“${name}”？该操作不可撤销，相关回收站条目与内容会一并清除。`,
    confirmLabel: "彻底删除",
    danger: true,
  });
}
