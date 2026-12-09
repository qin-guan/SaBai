<script setup lang="ts">
import { PhUserPlus } from '@phosphor-icons/vue'

/**
 * "Not them? Register new patient": opens registration with the photo just
 * taken. `prominent` when there is no match, so it reads as the next step.
 * The N shortcut is registered by the page.
 */
const props = withDefaults(defineProps<{ prominent?: boolean, title?: string, subtitle?: string }>(), {
  prominent: false,
  title: 'Not them? Register new patient',
  subtitle: 'Uses the photo you just took',
})
const emit = defineEmits<{ register: [] }>()
</script>

<template>
  <button
    type="button"
    class="group flex w-full items-center rounded-lg border-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
    :class="props.prominent
      ? 'min-h-24 gap-4 border-brand-hover bg-brand-subtle px-5 py-4 shadow-sm hover:bg-brand/30'
      : 'min-h-20 gap-3 border-primary/50 bg-card px-4 py-3 hover:border-primary hover:bg-accent/60'"
    @click="emit('register')"
  >
    <span
      class="inline-flex shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
      :class="props.prominent ? 'size-14' : 'size-11'"
      aria-hidden="true"
    >
      <PhUserPlus weight="bold" :class="props.prominent ? 'size-7' : 'size-5'" />
    </span>
    <span class="min-w-0 flex-1">
      <span class="block font-bold" :class="props.prominent ? 'text-lg' : 'text-base'">{{ props.title }}</span>
      <span class="block text-sm text-muted-foreground">{{ props.subtitle }}</span>
    </span>
    <!-- Looks like a button so it reads as an action; the whole card is the click target. -->
    <span
      class="inline-flex shrink-0 items-center gap-1.5 rounded-md font-bold max-sm:hidden"
      :class="props.prominent
        ? 'h-12 bg-brand px-6 text-base text-brand-foreground shadow-sm group-hover:bg-brand-hover'
        : 'h-10 border border-primary px-4 text-sm text-primary group-hover:bg-primary group-hover:text-primary-foreground'"
      aria-hidden="true"
    >
      Register <ShortcutHint class="hidden kb:inline-flex" keys="N" />
    </span>
  </button>
</template>
