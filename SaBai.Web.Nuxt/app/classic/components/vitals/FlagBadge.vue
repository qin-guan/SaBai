<script setup lang="ts">
import { HiExclamationTriangle } from '~/classic/icons'
import type { ClinicalFlag } from '~/classic/lib/utils/vitals'

// `FlagBadge` of SaBai.Web's pages/vitals/[id]/index.tsx.
defineProps<{ flag: ClinicalFlag }>()
</script>

<template>
  <span
    :class="[
      'inline-flex items-center rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset',
      flag.severity === 'warning'
        ? 'bg-warning-subtle text-warning'
        : 'bg-danger-subtle text-danger',
    ]"
    :title="flag.detail"
  ><HiExclamationTriangle aria-hidden="true" class="mr-1 h-4 w-4" />{{ flag.label }}</span>
</template>
