import toast from "react-hot-toast";
import type { BroadcastNotification } from "@/lib/validation/broadcasts";

// A broadcast stays on screen until it is dismissed, so it can't be missed
// by someone who was looking at a patient when it arrived.
const TOAST_DURATION_MS = Infinity;

// Outline colour by severity.
const TOAST_BORDER_CLASS: Record<BroadcastNotification["severity"], string> = {
  info: "border-2 border-info",
  warning: "border-2 border-warning",
  critical: "border-2 border-danger",
};

export function showBroadcastToast(broadcast: BroadcastNotification) {
  toast(
    (t) => (
      // react-hot-toast centres message text; broadcasts read better left-aligned.
      <div className="flex w-full items-start gap-3 text-left">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase text-text-muted">
            {broadcast.severity}
          </p>
          <p className="font-semibold">{broadcast.title}</p>
          <p className="line-clamp-3 text-sm whitespace-pre-line">
            {broadcast.body}
          </p>
          {broadcast.createdBy && (
            <p className="mt-1 text-xs text-text-muted">
              From {broadcast.createdBy}
            </p>
          )}
        </div>
        <button
          type="button"
          aria-label="Dismiss notification"
          className="-m-1 flex size-8 shrink-0 items-center justify-center text-xl leading-none text-text-muted hover:cursor-pointer hover:text-text sm:size-8 max-sm:size-11 max-sm:text-2xl"
          onClick={() => toast.dismiss(t.id)}
        >
          ×
        </button>
      </div>
    ),
    {
      id: `broadcast-${broadcast.id}`,
      className: TOAST_BORDER_CLASS[broadcast.severity],
      duration: TOAST_DURATION_MS,
      // react-hot-toast sizes toasts to their text and caps them at 350px.
      // Use one fixed width so every broadcast is easy to read, keeping a 16px
      // gutter on each side on phones.
      style: {
        width: "min(32rem, calc(100vw - 2rem))",
        maxWidth: "none",
      },
    },
  );
}
