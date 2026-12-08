import { computed, shallowRef, toValue, watch, type ComputedRef, type MaybeRefOrGetter } from 'vue'
import type { DefaultToastOptions, Toast, ToastType } from './types'

export const TOAST_EXPIRE_DISMISS_DELAY = 1000
export const TOAST_LIMIT = 20
export const DEFAULT_TOASTER_ID = 'default'

interface ToasterSettings {
  toastLimit: number
}

export enum ActionType {
  ADD_TOAST,
  UPDATE_TOAST,
  UPSERT_TOAST,
  DISMISS_TOAST,
  REMOVE_TOAST,
  START_PAUSE,
  END_PAUSE,
}

export type Action =
  | {
      type: ActionType.ADD_TOAST
      toast: Toast
    }
  | {
      type: ActionType.UPSERT_TOAST
      toast: Toast
    }
  | {
      type: ActionType.UPDATE_TOAST
      toast: Partial<Toast>
    }
  | {
      type: ActionType.DISMISS_TOAST
      toastId?: string
    }
  | {
      type: ActionType.REMOVE_TOAST
      toastId?: string
    }
  | {
      type: ActionType.START_PAUSE
      time: number
    }
  | {
      type: ActionType.END_PAUSE
      time: number
    }

export interface ToasterState {
  toasts: Toast[]
  settings: ToasterSettings
  pausedAt: number | undefined
}

interface State {
  [toasterId: string]: ToasterState
}

export const reducer = (state: ToasterState, action: Action): ToasterState => {
  const { toastLimit } = state.settings

  switch (action.type) {
    case ActionType.ADD_TOAST:
      return {
        ...state,
        toasts: [action.toast, ...state.toasts].slice(0, toastLimit),
      }

    case ActionType.UPDATE_TOAST:
      return {
        ...state,
        toasts: state.toasts.map((t) => (t.id === action.toast.id ? { ...t, ...action.toast } : t)),
      }

    case ActionType.UPSERT_TOAST: {
      const { toast } = action
      return reducer(state, {
        type: state.toasts.find((t) => t.id === toast.id)
          ? ActionType.UPDATE_TOAST
          : ActionType.ADD_TOAST,
        toast,
      })
    }

    case ActionType.DISMISS_TOAST: {
      const { toastId } = action

      return {
        ...state,
        toasts: state.toasts.map((t) =>
          t.id === toastId || toastId === undefined
            ? {
                ...t,
                dismissed: true,
                visible: false,
              }
            : t,
        ),
      }
    }
    case ActionType.REMOVE_TOAST:
      if (action.toastId === undefined) {
        return {
          ...state,
          toasts: [],
        }
      }
      return {
        ...state,
        toasts: state.toasts.filter((t) => t.id !== action.toastId),
      }

    case ActionType.START_PAUSE:
      return {
        ...state,
        pausedAt: action.time,
      }

    case ActionType.END_PAUSE: {
      const diff = action.time - (state.pausedAt || 0)

      return {
        ...state,
        pausedAt: undefined,
        toasts: state.toasts.map((t) => ({
          ...t,
          pauseDuration: t.pauseDuration + diff,
        })),
      }
    }
  }
}

const listeners: Array<[toasterId: string, reducer: (state: ToasterState) => void]> = []

const defaultToasterState: ToasterState = {
  toasts: [],
  pausedAt: undefined,
  settings: {
    toastLimit: TOAST_LIMIT,
  },
}
const memoryState: State = {}

/** The current state of a toaster, outside any component. */
export const getToasterState = (toasterId = DEFAULT_TOASTER_ID): ToasterState =>
  memoryState[toasterId] || defaultToasterState

export const dispatch = (action: Action, toasterId = DEFAULT_TOASTER_ID) => {
  const next = reducer(memoryState[toasterId] || defaultToasterState, action)
  memoryState[toasterId] = next
  // A copy: a listener may unsubscribe while it is being told.
  ;[...listeners].forEach(([id, listener]) => {
    if (id === toasterId) {
      listener(next)
    }
  })
}

export const dispatchAll = (action: Action) =>
  Object.keys(memoryState).forEach((toasterId) => dispatch(action, toasterId))

export const getToasterIdFromToastId = (toastId: string) =>
  Object.keys(memoryState).find((toasterId) =>
    memoryState[toasterId]?.toasts.some((t) => t.id === toastId),
  )

export const createDispatch =
  (toasterId = DEFAULT_TOASTER_ID) =>
  (action: Action) => {
    dispatch(action, toasterId)
  }

export const defaultTimeouts: {
  [key in ToastType]: number
} = {
  blank: 4000,
  error: 4000,
  success: 2000,
  loading: Infinity,
  custom: 4000,
}

/** A toaster's toasts with the toaster's `toastOptions` and the default durations applied. */
export const mergeToasts = (toasts: Toast[], toastOptions: DefaultToastOptions = {}): Toast[] =>
  toasts.map((t) => ({
    ...toastOptions,
    ...toastOptions[t.type],
    ...t,
    removeDelay: t.removeDelay || toastOptions[t.type]?.removeDelay || toastOptions?.removeDelay,
    duration:
      t.duration ||
      toastOptions[t.type]?.duration ||
      toastOptions?.duration ||
      defaultTimeouts[t.type],
    style: {
      ...toastOptions.style,
      ...toastOptions[t.type]?.style,
      ...t.style,
    },
  }))

/**
 * react-hot-toast's `useStore` (exported as `useToasterStore`): the state of
 * one toaster, as a computed ref. Both arguments may be refs or getters.
 */
export const useStore = (
  toastOptions: MaybeRefOrGetter<DefaultToastOptions | undefined> = {},
  toasterId: MaybeRefOrGetter<string | undefined> = DEFAULT_TOASTER_ID,
): ComputedRef<ToasterState> => {
  const id = () => toValue(toasterId) || DEFAULT_TOASTER_ID
  const state = shallowRef<ToasterState>(memoryState[id()] || defaultToasterState)

  watch(
    id,
    (currentId, _previous, onCleanup) => {
      const setState = (next: ToasterState) => {
        state.value = next
      }
      state.value = memoryState[currentId] || defaultToasterState
      const entry: [string, (state: ToasterState) => void] = [currentId, setState]
      listeners.push(entry)
      onCleanup(() => {
        const index = listeners.indexOf(entry)
        if (index > -1) {
          listeners.splice(index, 1)
        }
      })
    },
    { immediate: true, flush: 'sync' },
  )

  return computed(() => ({
    ...state.value,
    toasts: mergeToasts(state.value.toasts, toValue(toastOptions) || {}),
  }))
}
