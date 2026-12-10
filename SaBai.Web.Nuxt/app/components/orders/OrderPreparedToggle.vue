<script setup lang="ts">
/**
 * "Prepared": the pharmacist has set the order aside, ready to hand over. A
 * step before dispensing (which takes it off the shelf), so it never changes
 * stock or status. Pharmacists get a checkbox; everyone else only sees the
 * mark once it is set.
 */
const props = defineProps<{
  /** When it was prepared; null/undefined while it is not. */
  preparedAt?: string | null
  /** Pharmacy roles can tick it. */
  editable: boolean
  /** The medication, for the screen reader. */
  label: string
  busy?: boolean
}>()
const emit = defineEmits<{ toggle: [prepared: boolean] }>()

const prepared = computed(() => !!props.preparedAt)
</script>

<template>
  <label
    v-if="props.editable"
    class="flex w-fit cursor-pointer items-center gap-1.5 text-xs font-semibold select-none touch:min-h-11 touch:text-sm"
    :class="prepared ? 'text-success' : 'text-muted-foreground'"
  >
    <input
      type="checkbox"
      class="size-4 accent-primary touch:size-5"
      :checked="prepared"
      :disabled="props.busy"
      :aria-label="`${props.label}: prepared`"
      data-prepared-toggle
      @change="emit('toggle', ($event.target as HTMLInputElement).checked)"
    >
    {{ prepared ? 'Prepared' : 'Mark prepared' }}
    <time v-if="props.preparedAt" :datetime="props.preparedAt" class="font-normal tabular-nums">{{ formatLogTime(props.preparedAt) }}</time>
  </label>
  <p v-else-if="prepared" class="text-xs font-semibold text-success" data-prepared-label>
    Prepared <time :datetime="props.preparedAt!" class="font-normal tabular-nums">{{ formatLogTime(props.preparedAt!) }}</time>
  </p>
</template>
