import { defineComponent, h, type PropType } from 'vue'
import './styles.css'

const themeProps = {
  primary: { type: String as PropType<string | undefined>, default: undefined },
  secondary: { type: String as PropType<string | undefined>, default: undefined },
}

const themedIcon = (name: string, className: string) =>
  defineComponent({
    name,
    props: themeProps,
    setup(props) {
      return () =>
        h('div', {
          class: className,
          style: {
            '--rht-primary': props.primary || undefined,
            '--rht-secondary': props.secondary || undefined,
          },
        })
    },
  })

export const CheckmarkIcon = themedIcon('CheckmarkIcon', 'rht-checkmark-icon')
export const ErrorIcon = themedIcon('ErrorIcon', 'rht-error-icon')
export const LoaderIcon = themedIcon('LoaderIcon', 'rht-loader-icon')
