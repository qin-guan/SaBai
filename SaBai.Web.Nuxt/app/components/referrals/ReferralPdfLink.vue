<script setup lang="ts">
import { formatPatientName } from '~/utils/patient'
import { PhFilePdf } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { paths } from '@/utils/paths'

/**
 * Downloads a referral as a PDF (`GET /referrals/:id/pdf`, an attachment). Like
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

const accessibleName = computed(() => (props.patientName ? `Download referral PDF for ${formatPatientName(props.patientName)}` : 'Download referral PDF'))

function onClick(event: MouseEvent) {
  if (!isOnline.value) {
    event.preventDefault()
    toast.warning('The PDF needs an internet connection.')
  }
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
