<script setup lang="ts">
import { PhWarningOctagon } from '@phosphor-icons/vue'
import { Label } from '@/components/ui/label'

/**
 * A tapped answer (Yes / No, Never / Sometimes…): a label over a
 * `ChoiceGroup`, with the same label style, spacing, hint and error as
 * `FormField`, so typed and tapped questions read as one kind of field (and
 * the label grows on phones like every other label).
 *
 * The label is a span, not a <label>: a button group has no single control to
 * point at. The default slot receives `labelledby`, `describedby` and
 * `invalid` to wire into the group.
 * `inline` puts the label beside the buttons, for short checklists.
 */
const props = defineProps<{
  label: string
  required?: boolean
  error?: string | null
  hint?: string
  inline?: boolean
  id?: string
}>()

const autoId = useId()
const labelId = computed(() => props.id ?? `cf-${autoId}`)
const describedby = computed(
  () =>
    [props.error && `${labelId.value}-err`, props.hint && `${labelId.value}-hint`]
      .filter(Boolean)
      .join(' ') || undefined,
)
</script>

<template>
  <div class="flex min-w-0" :class="props.inline ? 'flex-wrap items-center gap-x-3 gap-y-1.5' : 'flex-col gap-1.5'">
    <Label :id="labelId" as="span" class="font-semibold" :class="props.inline && 'min-w-32'">
      <span>
        {{ props.label }}
        <span v-if="props.required" class="text-destructive" aria-hidden="true">*</span>
        <span v-if="props.required" class="sr-only">(required)</span>
      </span>
    </Label>
    <slot :labelledby="labelId" :describedby="describedby" :invalid="!!props.error" />
    <p v-if="props.hint && !props.error" :id="`${labelId}-hint`" class="text-xs text-muted-foreground touch:text-sm" :class="props.inline && 'basis-full'">
      {{ props.hint }}
    </p>
    <p
      v-if="props.error"
      :id="`${labelId}-err`"
      class="flex items-start gap-1 text-xs font-medium text-destructive touch:text-sm"
      :class="props.inline && 'basis-full'"
      role="alert"
    >
      <PhWarningOctagon class="mt-px size-3.5 shrink-0" aria-hidden="true" />
      {{ props.error }}
    </p>
  </div>
</template>
