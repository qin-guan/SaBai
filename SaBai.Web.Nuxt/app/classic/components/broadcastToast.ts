import { h } from "vue";
import toast from "~/classic/lib/toast";
import type { BroadcastNotification } from "~/classic/lib/validation/broadcasts";
import BroadcastToast from "./BroadcastToast.vue";

// How long each severity stays on screen (default when unset).
const TOAST_DURATION_MS: Partial<
  Record<BroadcastNotification["severity"], number>
> = {
  warning: 8000,
  // Critical stays until dismissed so it can't be missed.
  critical: Infinity,
};

// Outline colour by severity.
const TOAST_BORDER_CLASS: Record<BroadcastNotification["severity"], string> = {
  info: "border-2 border-info",
  warning: "border-2 border-warning",
  critical: "border-2 border-danger",
};

export function showBroadcastToast(broadcast: BroadcastNotification) {
  toast((t: { id: string }) => h(BroadcastToast, { t, broadcast }), {
    id: `broadcast-${broadcast.id}`,
    className: TOAST_BORDER_CLASS[broadcast.severity],
    duration: TOAST_DURATION_MS[broadcast.severity],
    // react-hot-toast sizes toasts to their text and caps them at 350px.
    // Use one fixed width so every broadcast is easy to read, keeping a 16px
    // gutter on each side on phones.
    style: {
      width: "min(32rem, calc(100vw - 2rem))",
      maxWidth: "none",
    },
  });
}
