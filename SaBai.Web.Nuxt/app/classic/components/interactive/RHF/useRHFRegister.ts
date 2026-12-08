import { toValue, type MaybeRefOrGetter } from 'vue'
import { useFormContext, type RegisterOptions } from '~/classic/lib/form'

/**
 * Returns a function that registers the field; call it in the template
 * (`v-bind="registerProps()"`), so the field registers on every render as it
 * does in React.
 */
export function useRHFRegister(
  name: MaybeRefOrGetter<string>,
  label: MaybeRefOrGetter<string>,
  isRequired: MaybeRefOrGetter<boolean> = false,
  registerOptions: MaybeRefOrGetter<RegisterOptions> = {},
) {
  const { register } = useFormContext()
  const registerProps = () =>
    register(toValue(name), {
      required: { message: `Missing ${toValue(label)}!`, value: toValue(isRequired) },
      ...toValue(registerOptions),
    })
  return registerProps
}
