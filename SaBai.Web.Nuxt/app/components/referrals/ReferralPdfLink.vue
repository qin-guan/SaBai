<script setup lang="ts">
import { PhFilePdf } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { paths } from '@/utils/paths'

/**
 * Opens a referral's PDF (`GET /referrals/:id/pdf`) in the preview dialog. Like
 * the consult PDF, it is made by the server, so it needs a connection.
 */
const props = withDefaults(
  defineProps<{
    referralId: string | number
    /** Names the patient in the accessible name when several referrals share a screen. */
    patientName?: string
    variant?: 'default' | 'outline' | 'ghost' | 'secondary'
    size?: 'default' | 'sm' | 'icon'
    label?: string
    showLabel?: boolean
  }>(),
  {
    variant: 'outline',
    size: 'sm',
    label: 'Referral PDF',
    showLabel: true,
  },
)

const { isOnline } = useSyncState()

const accessibleName = computed(() => (props.patientName ? `Open referral PDF for ${props.patientName}` : 'Open referral PDF'))

function onClick(event: MouseEvent) {
  if (!isOnline.value) {
    event.preventDefault()
    toast.warning('The PDF needs an internet connection.')
    return
  }
  // Shown in the preview dialog, which also offers the download; a Ctrl/Cmd click still opens the link itself.
  previewOnClick(event, { url: paths.referralPdf(props.referralId), name: props.patientName ? `Referral for ${props.patientName}.pdf` : 'Referral.pdf', kind: 'pdf' })
}
</script>

<template>
  <Button
    as-child
    :variant="props.variant"
    :size="props.size"
    class="gap-1.5 touch:h-9"
  >
    <a
      :href="paths.referralPdf(props.referralId)"
      target="_blank"
      rel="noopener noreferrer"
      aria-haspopup="dialog"
      :title="isOnline ? accessibleName : 'The PDF needs an internet connection'"
      :aria-label="accessibleName"
      @click="onClick"
    >
      <PhFilePdf
        class="size-4 shrink-0"
        :class="props.variant !== 'default' && 'text-destructive'"
        aria-hidden="true"
      />
      <span v-if="props.showLabel">{{ props.label }}</span>
    </a>
  </Button>
</template>
