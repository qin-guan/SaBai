<script setup lang="ts">
import type { SaBaiAPIDomainReferralKindKey } from '@sabai/sdk/types'

/**
 * Marks a dental referral. Medical referrals are the default, so they get no
 * badge and the list stays quiet.
 */
defineProps<{ kind: SaBaiAPIDomainReferralKindKey }>()
</script>

<template>
  <span
    v-if="kind === 'Dental'"
    class="inline-flex items-center rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700 ring-1 ring-inset ring-sky-200"
  >Dental</span>
</template>
