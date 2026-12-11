import { defineComponent, nextTick, ref } from 'vue'
import { describe, expect, it } from 'vitest'
import { toast } from 'vue-sonner'
import 'vue-sonner/style.css'
import ClassicModal from '~/classic/components/interactive/Modal.vue'
import { Toaster as ClassicToaster } from '~/classic/lib/toast'
import AppDialog from '~/components/app/AppDialog.vue'
import { Toaster } from '~/components/ui/sonner'
import { mountWithApp, settle } from './support'

describe('toasts over a full-screen dialog', () => {
  it('keeps the toaster pointer-events-auto so toasts stay tappable while a dialog is open', async () => {
    const Host = defineComponent({
      components: { AppDialog, Toaster },
      template: `
        <div>
          <AppDialog title="Guided vision test" @close="() => {}">
            <p>Step 1</p>
          </AppDialog>
          <Toaster close-button />
        </div>
      `,
    })

    mountWithApp(Host, {})
    await settle()

    // Reka's modal layer disables body pointer events; Sonner must opt back in.
    expect(document.body.style.pointerEvents).toBe('none')

    const toaster = document.querySelector('[data-sonner-toaster]')
    expect(toaster).toBeTruthy()
    expect(toaster!.classList.contains('pointer-events-auto')).toBe(true)

    toast.success('Still dismissible', { duration: Number.POSITIVE_INFINITY })
    await settle()
    await nextTick()

    const close = document.querySelector<HTMLButtonElement>('[data-close-button]')
    expect(close).toBeTruthy()
    // Close control is a descendant of the toaster that opted into pointer events.
    expect(close!.closest('.pointer-events-auto')).toBeTruthy()

    // Toast targets are recognized so dialog outside-dismiss handlers leave the
    // vision guide open (see keepDialogOpenForToast).
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeTruthy()
  })

  it('moves page toasters into an open classic modal, where a native dialog leaves them interactive', async () => {
    // jsdom has no top layer; the dialog only needs to count as opened.
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.setAttribute('open', '')
    }
    const open = ref(true)
    const Host = defineComponent({
      components: { ClassicModal, ClassicToaster, Toaster },
      setup: () => ({ open }),
      template: `
        <div id="page">
          <ClassicModal v-if="open" title="Edit village"><p>Body</p></ClassicModal>
          <ClassicToaster />
          <Toaster />
        </div>
      `,
    })

    mountWithApp(Host, {})
    // The modal opens on the next animation frame.
    await new Promise(resolve => requestAnimationFrame(resolve))
    await settle()

    const dialog = document.querySelector('dialog')!
    expect(dialog.querySelector('[data-rht-toaster]')).toBeTruthy()
    expect(dialog.querySelector('[data-sonner-toaster]')).toBeTruthy()

    open.value = false
    await settle()
    const page = document.getElementById('page')!
    expect(page.querySelector('[data-rht-toaster]')).toBeTruthy()
    expect(page.querySelector('[data-sonner-toaster]')).toBeTruthy()
  })
})
