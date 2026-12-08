<script setup lang="ts">
import Button from '~/classic/components/interactive/Button/Button.vue'

/** A file waiting to be uploaded, with its description. */
const props = defineProps<{
  file: File
  description: string
  disabled: boolean
  onDescriptionChange: (description: string) => void
  onRemove: () => void
}>()

function formatSize(bytes: number) {
  const kb = bytes / 1024
  return kb >= 1024 ? `${(kb / 1024).toFixed(2)} MB` : `${kb.toFixed(2)} KB`
}

function onInput(e: Event) {
  const target = e.target as HTMLInputElement
  props.onDescriptionChange(target.value)
}
</script>

<template>
  <li class="flex flex-col gap-2 p-3">
    <div class="flex items-start justify-between gap-2">
      <div class="min-w-0">
        <p class="break-all font-medium text-slate-900">{{ file.name }}</p>
        <p class="text-sm text-slate-500">{{ formatSize(file.size) }}</p>
      </div>
      <Button
        colour="red"
        variant="outline"
        size="small"
        title="Remove"
        :disabled="disabled"
        :on-click="onRemove"
      />
    </div>
    <input
      type="text"
      :aria-label="`Description for ${file.name}`"
      placeholder="Add description..."
      :value="description"
      :disabled="disabled"
      class="w-full rounded border border-slate-300 px-2 py-1 text-sm"
      @input="onInput"
    />
  </li>
</template>
