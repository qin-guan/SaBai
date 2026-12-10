<script setup lang="ts">
import type { OrderStatusKey } from '~/offline/mutations/medication'

/** Pending / Dispensed / Cancelled as a status badge: waiting (warning), done (success), not dispensed (danger). */
defineProps<{ status: OrderStatusKey }>()
</script>

<template>
  <StatusBadge :tone="ORDER_STATUS_TONES[status]">
    {{ ORDER_STATUS_LABELS[status] }}
  </StatusBadge>
</template>
