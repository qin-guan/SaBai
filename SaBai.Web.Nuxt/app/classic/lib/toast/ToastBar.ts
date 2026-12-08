import { defineComponent, h, type CSSProperties, type PropType, type SlotsType, type VNodeChild } from 'vue'
import { ToastIcon } from './ToastIcon'
import { resolveValue, type Toast, type ToastPosition } from './types'
import { prefersReducedMotion, renderValue, withUnits } from './utils'
import './styles.css'

const getAnimationStyle = (position: ToastPosition, visible: boolean): CSSProperties => {
  const top = position.includes('top')

  const [enter, exit] = prefersReducedMotion()
    ? ['rht-fade-in', 'rht-fade-out']
    : top
      ? ['rht-enter-top', 'rht-exit-top']
      : ['rht-enter-bottom', 'rht-exit-bottom']

  return {
    animation: visible
      ? `${enter} 0.35s cubic-bezier(.21,1.02,.73,1) forwards`
      : `${exit} 0.4s forwards cubic-bezier(.06,.71,.55,1)`,
  }
}

/**
 * The default look of a toast. The default slot replaces its content and
 * receives the rendered `icon` and `message`:
 * `<ToastBar :toast="t" v-slot="{ icon, message }">`.
 */
export const ToastBar = defineComponent({
  name: 'ToastBar',
  inheritAttrs: false,
  props: {
    toast: { type: Object as PropType<Toast>, required: true },
    position: { type: String as PropType<ToastPosition>, default: undefined },
  },
  slots: Object as SlotsType<{
    default?: (components: { icon: VNodeChild; message: VNodeChild }) => VNodeChild
  }>,
  setup(props, { slots, attrs }) {
    return () => {
      const toast = props.toast
      const animationStyle: CSSProperties = toast.height
        ? getAnimationStyle(toast.position || props.position || 'top-center', toast.visible)
        : { opacity: 0 }

      const icon = h(ToastIcon, { toast })
      const message = h(
        'div',
        { class: 'rht-message', ...toast.ariaProps },
        [renderValue(resolveValue(toast.message, toast), toast)],
      )

      const { class: attrsClass, style: attrsStyle, ...rest } = attrs

      return h(
        'div',
        {
          ...rest,
          class: ['rht-toast-bar', toast.className, attrsClass],
          style: [animationStyle, attrsStyle as CSSProperties, withUnits(toast.style)],
        },
        slots.default ? [slots.default({ icon, message })] : [icon, message],
      )
    }
  },
})
