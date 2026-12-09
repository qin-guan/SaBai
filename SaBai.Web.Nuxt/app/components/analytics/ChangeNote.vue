<script setup lang="ts">
import { PhArrowDown, PhArrowUp, PhMinus } from '@phosphor-icons/vue'

/** How a number moved against the compared days: an arrow, the difference and what it was. */
const props = defineProps<{ current: number, previous: number }>()
const change = computed(() => changeFrom(props.current, props.previous))
</script>

<template>
  <p class="flex flex-wrap items-center gap-x-1 text-xs tabular-nums text-muted-foreground" data-change>
    <span class="inline-flex items-center gap-0.5 font-semibold text-foreground">
      <PhArrowUp v-if="change.direction === 'up'" class="size-3 shrink-0" weight="bold" aria-hidden="true" />
      <PhArrowDown v-else-if="change.direction === 'down'" class="size-3 shrink-0" weight="bold" aria-hidden="true" />
      <PhMinus v-else class="size-3 shrink-0" weight="bold" aria-hidden="true" />
      {{ changeLabel(change) }}
    </span>
    <span class="whitespace-nowrap">was {{ props.previous.toLocaleString('en-GB') }}</span>
  </p>
</template>
