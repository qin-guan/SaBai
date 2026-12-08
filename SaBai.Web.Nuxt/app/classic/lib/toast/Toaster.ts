import {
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
import { resolveValue, type DefaultToastOptions, type Toast, type ToastPosition } from './types'
import { useToaster } from './useToaster'
import { prefersReducedMotion, renderValue, withUnits } from './utils'
import './styles.css'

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
    const el = ref<HTMLElement | null>(null)
    let observer: MutationObserver | undefined

    onMounted(() => {
      const element = el.value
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
    onBeforeUnmount(() => observer?.disconnect())

    // `class` and `style` fall through to the div.
    return () => h('div', { ref: el }, slots.default?.())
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

    return () =>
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
      )
  },
})
