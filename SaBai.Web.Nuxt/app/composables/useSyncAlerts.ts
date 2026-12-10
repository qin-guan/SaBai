import { toast } from 'vue-sonner'
import { connectionPhase, countChanges, UPDATED_MESSAGE, WENT_OFFLINE_DETAIL, WENT_OFFLINE_MESSAGE } from '~/offline/syncWarning'

const CONNECTION_TOAST = 'sync-connection'
const FAILED_TOAST = 'sync-failed'

/**
 * Tells the user, the moment it happens, that the connection was lost or came
 * back, and that a change of theirs could not be synced. The app shell calls
 * this once; `SyncWarningBanner` keeps the state on screen afterwards.
 */
export function useSyncAlerts(): void {
  const { isOffline, isUpdating, pendingCount, failedCount } = useSyncState()

  // Offline during an announced update says nothing here (the banner does, calmly).
  // If the update outlasts its window the phase becomes 'offline' and the usual warning appears.
  watch(() => connectionPhase(isOffline.value, isUpdating.value), (phase, before) => {
    if (phase === 'offline') {
      toast.warning(WENT_OFFLINE_MESSAGE, { id: CONNECTION_TOAST, description: WENT_OFFLINE_DETAIL, duration: 12_000 })
    }
    else if (phase === 'online') {
      toast.success(before === 'updating' ? UPDATED_MESSAGE : 'Back online.', {
        id: CONNECTION_TOAST,
        description: pendingCount.value > 0 ? `Sending ${countChanges(pendingCount.value)} saved on this device…` : undefined,
        duration: 5_000,
      })
    }
  })

  watch(failedCount, (count, before) => {
    if (count === 0) {
      toast.dismiss(FAILED_TOAST)
    }
    else if (count > before) {
      // Stays until dismissed: the change is not on the server and someone has to act.
      toast.error(`${countChanges(count)} could not be synced.`, {
        id: FAILED_TOAST,
        description: `${count === 1 ? 'It is' : 'They are'} not on the server. Review ${count === 1 ? 'it' : 'them'} now.`,
        duration: Infinity,
        action: { label: 'Review', onClick: () => void navigateTo(paths.settingsSync()) },
      })
    }
  })
}
