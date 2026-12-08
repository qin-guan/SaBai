<script lang="ts">
// Long text starts collapsed so one broadcast can't push the rest off screen.
const COLLAPSE_AFTER_CHARS = 200
// Must match the line-clamp-3 class used when collapsed.
const COLLAPSE_AFTER_LINES = 3

function isLongText(text: string) {
  return text.length > COLLAPSE_AFTER_CHARS || text.split('\n').length > COLLAPSE_AFTER_LINES
}
</script>

<script setup lang="ts">
import { computed, ref } from 'vue'

const props = withDefaults(
  defineProps<{
    text: string
    className?: string
  }>(),
  { className: '' },
)

const expanded = ref(false)
const isLong = computed(() => isLongText(props.text))
</script>

<template>
  <div :class="className">
    <p :class="['whitespace-pre-line break-words', isLong && !expanded && 'line-clamp-3']">{{ text }}</p>
    <button
      v-if="isLong"
      type="button"
      :aria-expanded="expanded"
      class="mt-1 text-xs font-medium text-blue-600 hover:cursor-pointer hover:underline"
      @click="expanded = !expanded"
    >{{ expanded ? 'Show less' : 'Show more' }}</button>
  </div>
</template>
