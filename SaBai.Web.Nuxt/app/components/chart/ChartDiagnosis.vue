<script setup lang="ts">
import { useResizeObserver } from '@vueuse/core'
import type { SaBaiAPIDomainDiagnosisCategoryKey as DiagnosisCategoryKey } from '@sabai/sdk/types'

/**
 * One diagnosis in the chart snapshot. A short name is set bold with its
 * category beside it. Long details are a clinical note (imported records
 * often hold the whole consult write-up there): set in regular weight, one
 * finding per line, with the category above, and clamped to a few lines
 * with a button to read the rest.
 */
const props = defineProps<{
  details: string
  category: DiagnosisCategoryKey | null
}>()

const lines = computed(() => diagnosisNoteLines(props.details))
const categoryLabel = computed(() => diagnosisCategoryLabel(props.category))

const expanded = ref(false)
const body = ref<HTMLElement | null>(null)
// Whether the clamp hides anything; measured, as how far a note wraps depends on the width.
const overflows = ref(false)
function measure() {
  const el = body.value
  if (el && !expanded.value) overflows.value = el.scrollHeight > el.clientHeight + 1
}
useResizeObserver(body, measure)
watch(lines, () => nextTick(measure))
</script>

<template>
  <p v-if="!lines" class="break-words">
    <span class="font-semibold">{{ details.trim() }}</span>
    <span class="text-muted-foreground"> · {{ categoryLabel }}</span>
  </p>
  <div v-else class="flex min-w-0 flex-col gap-1">
    <p class="text-xs text-muted-foreground touch:text-sm">
      {{ categoryLabel }}
    </p>
    <div
      ref="body"
      class="max-w-[68ch] break-words leading-relaxed"
      :class="!expanded && 'line-clamp-4'"
    >
      <span
        v-for="(line, index) in lines"
        :key="index"
        class="block"
        :class="/^[-–•]\s/.test(line) && 'pl-[1.1em] -indent-[1.1em]'"
      >{{ line }}</span>
    </div>
    <button
      v-if="overflows"
      type="button"
      :aria-expanded="expanded"
      class="w-fit text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring touch:min-h-11"
      @click="expanded = !expanded"
    >
      {{ expanded ? 'Show less' : 'Show the full note' }}
    </button>
  </div>
</template>
