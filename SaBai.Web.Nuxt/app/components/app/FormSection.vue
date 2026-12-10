<script setup lang="ts">
/**
 * A titled group inside a panel: the middle step of the hierarchy, between the
 * panel's title (`text-base`, band) and field labels (`text-xs`). Use it for
 * the parts of a form (Diagnoses, Medication orders, Extraoral…) and for
 * headed parts of read-only panels (Past medical history…).
 *
 * Sections stacked in a `flex flex-col gap-5` are divided by a rule, so
 * the space between groups is clearly larger than the space within them.
 * `as="fieldset"` (default) groups form controls under a legend;
 * `as="section"` is for read-only content.
 */
const props = withDefaults(defineProps<{
  title?: string
  hint?: string
  required?: boolean
  as?: 'fieldset' | 'section' | 'div'
  /** Drop the rule above (the first section of a panel never shows one). */
  plain?: boolean
}>(), { as: 'fieldset' })

const autoId = useId()
const titleId = `fs-${autoId}`
</script>

<template>
  <!-- The rule and spacing sit on an outer box: a fieldset's own border would notch around its legend. -->
  <div class="form-section min-w-0" :class="!props.plain && 'border-t border-border pt-4 first:border-t-0 first:pt-0'">
    <component
      :is="props.as"
      class="m-0 flex min-w-0 flex-col gap-3 border-0 p-0"
      :aria-labelledby="props.as !== 'fieldset' && (props.title || $slots.title) ? titleId : undefined"
    >
      <component
        :is="props.as === 'fieldset' ? 'legend' : 'div'"
        v-if="props.title || $slots.title || $slots.actions"
        class="w-full p-0"
        :class="props.as === 'fieldset' && 'mb-3'"
      >
        <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h3 v-if="props.title || $slots.title" :id="titleId" class="flex min-w-0 items-center gap-2 text-sm font-bold text-foreground touch:text-base">
            <slot name="title">
              {{ props.title }}
            </slot>
            <span v-if="props.required" class="text-destructive" aria-hidden="true">*</span>
            <span v-if="props.required" class="sr-only">(required)</span>
          </h3>
          <div v-if="$slots.actions" class="flex flex-wrap items-center gap-2">
            <slot name="actions" />
          </div>
        </div>
      </component>
      <p v-if="props.hint" class="-mt-2 text-xs text-muted-foreground touch:text-sm">
        {{ props.hint }}
      </p>
      <slot />
    </component>
  </div>
</template>
