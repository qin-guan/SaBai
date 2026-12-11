import { defineComponent, nextTick } from 'vue'
import { describe, expect, it } from 'vitest'
import { toast } from 'vue-sonner'
import 'vue-sonner/style.css'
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
})
