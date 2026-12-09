import { toast } from 'vue-sonner'
import { countChanges, WENT_OFFLINE_DETAIL, WENT_OFFLINE_MESSAGE } from '~/offline/syncWarning'

const CONNECTION_TOAST = 'sync-connection'
const FAILED_TOAST = 'sync-failed'

/**
 * Tells the user, the moment it happens, that the connection was lost or came
 * back, and that a change of theirs could not be synced. The app shell calls
 * this once; `SyncWarningBanner` keeps the state on screen afterwards.
 */
export function useSyncAlerts(): void {
  const { isOffline, pendingCount, failedCount } = useSyncState()

  watch(isOffline, (offline) => {
    if (offline) {
      toast.warning(WENT_OFFLINE_MESSAGE, { id: CONNECTION_TOAST, description: WENT_OFFLINE_DETAIL, duration: 12_000 })
    }
    else {
      toast.success('Back online.', {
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
