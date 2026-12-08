<script setup lang="ts">
import { nextTick } from 'vue'
import { IoSearch } from '~/classic/icons'

defineOptions({ inheritAttrs: false })
const props = withDefaults(
  defineProps<{
    searchText: string
    setSearchText: (text: string) => void
    placeholder?: string
    ariaLabel?: string
    className?: string
    inputClassName?: string
  }>(),
  {
    placeholder: 'Search patients...',
    ariaLabel: undefined,
    className: undefined,
    inputClassName: undefined,
  },
)

function onInput(event: Event) {
  const input = event.target as HTMLInputElement
  props.setSearchText(input.value)
  // Controlled input: show what the state holds if the change was not taken.
  void nextTick(() => {
    if (input.value !== props.searchText) input.value = props.searchText
  })
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    props.setSearchText('')
  }
}
</script>

<template>
  <div :class="['flex flex-row grow bg-neutral-50 border border-neutral-100 rounded-lg', className, $attrs.class]">
    <input
      :class="['bg-neutral-50 focus:outline-none', inputClassName]"
      :placeholder="placeholder"
      :aria-label="ariaLabel"
      :value="searchText"
      @input="onInput"
      @keydown="onKeydown"
    >
    <div class="p-2">
      <IoSearch class="text-neutral-400" />
    </div>
  </div>
</template>
