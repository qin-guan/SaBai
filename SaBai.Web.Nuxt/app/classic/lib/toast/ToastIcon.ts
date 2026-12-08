import { defineComponent, h, type PropType } from 'vue'
import { CheckmarkIcon, ErrorIcon, LoaderIcon } from './icons'
import type { Toast } from './types'
import { renderValue } from './utils'
import './styles.css'

export const ToastIcon = defineComponent({
  name: 'ToastIcon',
  props: {
    toast: { type: Object as PropType<Toast>, required: true },
  },
  setup(props) {
    return () => {
      const { icon, type, iconTheme } = props.toast
      if (icon !== undefined) {
        if (typeof icon === 'string') {
          return h('div', { class: 'rht-animated-icon-wrapper' }, icon)
        } else {
          return renderValue(icon, props.toast)
        }
      }

      if (type === 'blank') {
        return null
      }

      return h('div', { class: 'rht-indicator-wrapper' }, [
        h(LoaderIcon, { ...iconTheme }),
        type !== 'loading'
          ? h('div', { class: 'rht-status-wrapper' }, [
              type === 'error' ? h(ErrorIcon, { ...iconTheme }) : h(CheckmarkIcon, { ...iconTheme }),
            ])
          : null,
      ])
    }
  },
})
