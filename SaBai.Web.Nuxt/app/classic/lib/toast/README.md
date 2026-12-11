# Toasts of the old design

A Vue port of `react-hot-toast` 2.6.1, the toast library of `SaBai.Web`: same
API, same defaults, same look and animations (the CSS goober generates there is
in `styles.css`, with `rht-` class names). Toasts can also be dismissed by
swiping in any direction (useful on phones).

```ts
import toast, { Toaster } from '~/classic/lib/toast'

toast('No form field changed!')                    // 4 s
toast.success('Successfully updated!')             // 2 s
toast.error(message, { toasterId: 'modal' })       // 4 s, in the toaster of the open modal
const id = toast.loading('Saving…')                // stays until replaced or dismissed
toast.success('Saved', { id })                     // replaces the toast with that id
toast.custom((t) => h(MyToast, { t }))             // no toast bar around the content, 4 s
toast.promise(promise, { loading, success, error })
toast.dismiss(id?, toasterId?)                     // animate out, removed 1 s later
toast.dismissAll(toasterId?)
toast.remove(id?, toasterId?)                      // remove at once
toast.removeAll(toasterId?)
```

Options: `id`, `duration`, `position`, `icon`, `iconTheme`, `style`,
`className`, `ariaProps`, `removeDelay`, `toasterId`.

```vue
<Toaster />
<Toaster toaster-id="modal" position="top-center" :toast-options="{ duration: 100 }" />
```

`Toaster` props: `position` (`top-center`), `toastOptions`, `reverseOrder`,
`gutter` (8), `containerStyle`, `containerClassName`, `toasterId`. A toast goes
to the toaster named by its `toasterId` option, and to the default toaster
(`<Toaster />` without `toasterId`) otherwise.

Also exported: `ToastBar`, `ToastIcon`, `CheckmarkIcon`, `ErrorIcon`,
`LoaderIcon`, `useToaster`, `useToasterStore` (both return computed refs and
accept refs or getters), `resolveValue` and the types.

## Content that is not plain text

Where react-hot-toast takes JSX, pass one of:

- a function `(t) => VNode`, built with Vue's `h()`; `t` is the toast (`t.id`,
  `t.visible`, …):

  ```ts
  toast((t) =>
    h('div', { class: 'flex w-full items-start gap-3 text-left' }, [
      h('p', { class: 'font-semibold' }, title),
      h('button', { type: 'button', onClick: () => toast.dismiss(t.id) }, '×'),
    ]),
  )
  toast.custom((t) => h(BroadcastToast, { t, broadcast }))
  ```

- a VNode: `toast(h('b', 'Saved'))`;
- a component (an imported `.vue` file or `defineComponent(...)`), which is
  rendered with the toast as its `toast` prop: `toast.custom(MyToast)`.

A function is always called as `(t) => content`, so a functional component
cannot be passed directly; wrap it: `(t) => h(Fn, { t })`. The `icon` option
takes the same values, or a string (an emoji).

## Render functions of the React components

- `<Toaster>{(t) => …}</Toaster>` is the default slot:
  `<Toaster v-slot="{ toast }"> … </Toaster>` (also given as `t`).
- `<ToastBar toast={t}>{({ icon, message }) => …}</ToastBar>` is the default
  slot: `<ToastBar :toast="toast" v-slot="{ icon, message }">`, where `icon`
  and `message` are VNodes: `<component :is="icon" />`.

## Styles

`style` and `containerStyle` are Vue style objects. As in React, a number
gets `px` (`{ top: 80 }`), except for unitless properties.
