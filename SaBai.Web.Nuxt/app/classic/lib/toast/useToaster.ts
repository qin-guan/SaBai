import { computed, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { ActionType, DEFAULT_TOASTER_ID, createDispatch, useStore, type Action } from './store'
import { toast } from './toast'
import type { DefaultToastOptions, Toast, ToastPosition } from './types'

export const REMOVE_DELAY = 1000

export const useToaster = (
  toastOptions?: MaybeRefOrGetter<DefaultToastOptions | undefined>,
  toasterId: MaybeRefOrGetter<string | undefined> = DEFAULT_TOASTER_ID,
) => {
  const currentToasterId = () => toValue(toasterId) || DEFAULT_TOASTER_ID
  const state = useStore(toastOptions, toasterId)
  const toasts = computed(() => state.value.toasts)
  const pausedAt = computed(() => state.value.pausedAt)
  const toastTimeouts = new Map<Toast['id'], ReturnType<typeof setTimeout>>()

  const dispatch = (action: Action) => createDispatch(currentToasterId())(action)

  const addToRemoveQueue = (toastId: string, removeDelay = REMOVE_DELAY) => {
    if (toastTimeouts.has(toastId)) {
      return
    }

    const timeout = setTimeout(() => {
      toastTimeouts.delete(toastId)
      dispatch({
        type: ActionType.REMOVE_TOAST,
        toastId: toastId,
      })
    }, removeDelay)

    toastTimeouts.set(toastId, timeout)
  }

  watch(
    [toasts, pausedAt, currentToasterId],
    (_values, _previous, onCleanup) => {
      if (pausedAt.value) {
        return
      }

      const id = currentToasterId()
      const now = Date.now()
      const timeouts = toasts.value.map((t) => {
        if (t.duration === Infinity) {
          return
        }

        const durationLeft = (t.duration || 0) + t.pauseDuration - (now - t.createdAt)

        if (durationLeft < 0) {
          if (t.visible) {
            toast.dismiss(t.id)
          }
          return
        }
        return setTimeout(() => toast.dismiss(t.id, id), durationLeft)
      })

      onCleanup(() => {
        timeouts.forEach((timeout) => timeout && clearTimeout(timeout))
      })
    },
    { immediate: true },
  )

  const startPause = () => {
    dispatch({
      type: ActionType.START_PAUSE,
      time: Date.now(),
    })
  }

  const updateHeight = (toastId: string, height: number) => {
    dispatch({
      type: ActionType.UPDATE_TOAST,
      toast: { id: toastId, height },
    })
  }

  const endPause = () => {
    if (pausedAt.value) {
      dispatch({ type: ActionType.END_PAUSE, time: Date.now() })
    }
  }

  const calculateOffset = (
    toast: Toast,
    opts?: {
      reverseOrder?: boolean
      gutter?: number
      defaultPosition?: ToastPosition
    },
  ) => {
    const { reverseOrder = false, gutter = 8, defaultPosition } = opts || {}

    const relevantToasts = toasts.value.filter(
      (t) => (t.position || defaultPosition) === (toast.position || defaultPosition) && t.height,
    )
    const toastIndex = relevantToasts.findIndex((t) => t.id === toast.id)
    const toastsBefore = relevantToasts.filter((toast, i) => i < toastIndex && toast.visible).length

    const offset = relevantToasts
      .filter((t) => t.visible)
      .slice(...(reverseOrder ? [toastsBefore + 1] : [0, toastsBefore]))
      .reduce((acc, t) => acc + (t.height || 0) + gutter, 0)

    return offset
  }

  // Keep track of dismissed toasts and remove them after the delay
  watch(
    toasts,
    (current) => {
      current.forEach((toast) => {
        if (toast.dismissed) {
          addToRemoveQueue(toast.id, toast.removeDelay)
        } else {
          // If toast becomes visible again, remove it from the queue
          const timeout = toastTimeouts.get(toast.id)
          if (timeout) {
            clearTimeout(timeout)
            toastTimeouts.delete(toast.id)
          }
        }
      })
    },
    { immediate: true },
  )

  return {
    toasts,
    handlers: {
      updateHeight,
      startPause,
      endPause,
      calculateOffset,
    },
  }
}
