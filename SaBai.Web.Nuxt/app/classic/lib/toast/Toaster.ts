import {
  Teleport,
  defineComponent,
  h,
  onBeforeUnmount,
  onMounted,
  ref,
  type CSSProperties,
  type PropType,
  type SlotsType,
  type VNodeChild,
} from 'vue'
import { ToastBar } from './ToastBar'
import { toast } from './toast'
import { resolveValue, type DefaultToastOptions, type Toast, type ToastPosition } from './types'
import { useToaster } from './useToaster'
import { prefersReducedMotion, renderValue, withUnits } from './utils'
import { toastHost } from '~/utils/toastLayer'
import './styles.css'

/** Distance (px) before a swipe counts as dismiss. Same ballpark as vue-sonner. */
const SWIPE_DISMISS_PX = 48

const ToastWrapper = defineComponent({
  name: 'ToastWrapper',
  props: {
    id: { type: String, required: true },
    onHeightUpdate: {
      type: Function as PropType<(id: string, height: number) => void>,
      required: true,
    },
  },
  setup(props, { slots }) {
    // Outer keeps the stack's translateY; inner takes the swipe transform.
    const outer = ref<HTMLElement | null>(null)
    const surface = ref<HTMLElement | null>(null)
    let observer: MutationObserver | undefined
    let pointerId: number | null = null
    let startX = 0
    let startY = 0
    let axis: 'x' | 'y' | null = null
    let swiping = false

    const resetSwipe = () => {
      pointerId = null
      axis = null
      swiping = false
      const node = surface.value
      if (node) {
        node.style.transform = ''
        node.style.opacity = ''
        node.style.transition = ''
        node.classList.remove('rht-swiping')
      }
    }

    const onPointerDown = (event: PointerEvent) => {
      if (event.button === 2) return
      // Leave buttons (dismiss ×, actions) alone.
      if ((event.target as HTMLElement | null)?.closest?.('button, a, input, textarea, select')) return
      pointerId = event.pointerId
      startX = event.clientX
      startY = event.clientY
      axis = null
      swiping = false
      surface.value?.setPointerCapture?.(event.pointerId)
    }

    const onPointerMove = (event: PointerEvent) => {
      if (pointerId !== event.pointerId || !surface.value) return
      const dx = event.clientX - startX
      const dy = event.clientY - startY
      if (!axis && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
        axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
        swiping = true
        surface.value.classList.add('rht-swiping')
        surface.value.style.transition = 'none'
      }
      if (!swiping || !axis) return
      const amount = axis === 'x' ? dx : dy
      surface.value.style.transform =
        axis === 'x' ? `translateX(${amount}px)` : `translateY(${amount}px)`
      surface.value.style.opacity = String(Math.max(0.35, 1 - Math.abs(amount) / 180))
    }

    const onPointerUp = (event: PointerEvent) => {
      if (pointerId !== event.pointerId) return
      const node = surface.value
      const dx = event.clientX - startX
      const dy = event.clientY - startY
      const amount = axis === 'x' ? dx : axis === 'y' ? dy : 0
      const shouldDismiss = swiping && Math.abs(amount) >= SWIPE_DISMISS_PX
      if (shouldDismiss && node) {
        const exit =
          axis === 'x'
            ? `translateX(${amount > 0 ? '120%' : '-120%'})`
            : `translateY(${amount > 0 ? '120%' : '-120%'})`
        node.style.transition = prefersReducedMotion()
          ? 'opacity 120ms ease-out'
          : 'transform 180ms ease-out, opacity 180ms ease-out'
        node.style.transform = exit
        node.style.opacity = '0'
        toast.dismiss(props.id)
        // Leave the exit transform until the toast is removed from the store.
        pointerId = null
        axis = null
        swiping = false
        return
      }
      if (node && swiping) {
        node.style.transition = prefersReducedMotion()
          ? 'opacity 120ms ease-out'
          : 'transform 180ms ease-out, opacity 180ms ease-out'
      }
      resetSwipe()
    }

    onMounted(() => {
      const element = outer.value
      if (element) {
        const updateHeight = () => {
          const height = element.getBoundingClientRect().height
          props.onHeightUpdate(props.id, height)
        }
        updateHeight()
        observer = new MutationObserver(updateHeight)
        observer.observe(element, {
          subtree: true,
          childList: true,
          characterData: true,
        })
      }
    })
    onBeforeUnmount(() => {
      observer?.disconnect()
      resetSwipe()
    })

    // Outer receives fallthrough `class` / `style` (stack position).
    return () =>
      h('div', { ref: outer }, [
        h(
          'div',
          {
            ref: surface,
            class: 'rht-toast-surface',
            onPointerdown: onPointerDown,
            onPointermove: onPointerMove,
            onPointerup: onPointerUp,
            onPointercancel: resetSwipe,
          },
          slots.default?.(),
        ),
      ])
  },
})

const getPositionStyle = (position: ToastPosition, offset: number): CSSProperties => {
  const top = position.includes('top')
  const verticalStyle: CSSProperties = top ? { top: 0 } : { bottom: 0 }
  const horizontalStyle: CSSProperties = position.includes('center')
    ? {
        justifyContent: 'center',
      }
    : position.includes('right')
      ? {
          justifyContent: 'flex-end',
        }
      : {}
  return {
    left: 0,
    right: 0,
    display: 'flex',
    position: 'absolute',
    transition: prefersReducedMotion() ? undefined : `all 230ms cubic-bezier(.21,1.02,.73,1)`,
    transform: `translateY(${offset * (top ? 1 : -1)}px)`,
    ...verticalStyle,
    ...horizontalStyle,
  }
}

const activeClass = 'rht-active'

const DEFAULT_OFFSET = 16

/**
 * Shows the toasts of one toaster (`toasterId`, the default one when omitted).
 * The default slot replaces the default `ToastBar` and receives the toast:
 * `<Toaster v-slot="{ toast }">`.
 */
export const Toaster = defineComponent({
  name: 'Toaster',
  props: {
    reverseOrder: { type: Boolean as PropType<boolean | undefined>, default: undefined },
    position: { type: String as PropType<ToastPosition>, default: 'top-center' },
    toastOptions: { type: Object as PropType<DefaultToastOptions>, default: undefined },
    gutter: { type: Number, default: undefined },
    toasterId: { type: String, default: undefined },
    containerStyle: { type: Object as PropType<CSSProperties>, default: undefined },
    containerClassName: { type: String, default: undefined },
  },
  slots: Object as SlotsType<{
    default?: (props: { toast: Toast; t: Toast }) => VNodeChild
  }>,
  setup(props, { slots }) {
    const { toasts, handlers } = useToaster(
      () => props.toastOptions,
      () => props.toasterId,
    )

    // While a native modal <dialog> is open, the only place a toast is not
    // inert is inside it, so the toaster moves there (see toastLayer.ts).
    return () => h(Teleport, { to: toastHost.value, disabled: !toastHost.value }, [
      h(
        'div',
        {
          'data-rht-toaster': props.toasterId || '',
          style: withUnits({
            position: 'fixed',
            zIndex: 9999,
            top: DEFAULT_OFFSET,
            left: DEFAULT_OFFSET,
            right: DEFAULT_OFFSET,
            bottom: DEFAULT_OFFSET,
            pointerEvents: 'none',
            ...props.containerStyle,
          }),
          class: props.containerClassName,
          onMouseenter: handlers.startPause,
          onMouseleave: handlers.endPause,
        },
        toasts.value.map((t) => {
          const toastPosition = t.position || props.position
          const offset = handlers.calculateOffset(t, {
            reverseOrder: props.reverseOrder,
            gutter: props.gutter,
            defaultPosition: props.position,
          })
          const positionStyle = getPositionStyle(toastPosition, offset)

          return h(
            ToastWrapper,
            {
              id: t.id,
              key: t.id,
              onHeightUpdate: handlers.updateHeight,
              class: t.visible ? activeClass : '',
              style: positionStyle,
            },
            {
              default: () =>
                t.type === 'custom'
                  ? renderValue(resolveValue(t.message, t), t)
                  : slots.default
                    ? slots.default({ toast: t, t })
                    : h(ToastBar, { toast: t, position: toastPosition }),
            },
          )
        }),
      ),
    ])
  },
})
