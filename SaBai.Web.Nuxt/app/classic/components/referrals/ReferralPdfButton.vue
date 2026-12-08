<script setup lang="ts">
import { ref } from 'vue'
import toast from '~/classic/lib/toast'
import { HiOutlineDocumentText } from '~/classic/icons'
import Button from '~/classic/components/interactive/Button/Button.vue'
import type { ButtonSize } from '~/classic/components/interactive/Button/buttonStyles'
import { fetchReferralPdf, saveBlob } from '~/classic/lib/api/referralPdf'

/**
 * Downloads the referral's PDF report. The PDF is fetched through the SDK
 * (same-origin, so the session cookie authorises it) and saved as a file; an
 * error toast shows if it fails.
 */
const props = withDefaults(
  defineProps<{
    referralId: string
    size?: ButtonSize
    className?: string
  }>(),
  { size: 'medium', className: undefined },
)

const isLoading = ref(false)

const download = async () => {
  isLoading.value = true
  try {
    saveBlob(
      await fetchReferralPdf(props.referralId),
      `referral-${props.referralId}.pdf`,
    )
  } catch (error) {
    toast.error(
      error instanceof Error
        ? error.message
        : 'Failed to download referral PDF.',
    )
  } finally {
    isLoading.value = false
  }
}
</script>

<template>
  <Button
    colour="indigo"
    title="Download Referral PDF"
    :size="size"
    :loading="isLoading"
    :onClick="download"
    :className="className"
  >
    <template #icon>
      <HiOutlineDocumentText class="h-5 w-5 shrink-0" />
    </template>
  </Button>
</template>
