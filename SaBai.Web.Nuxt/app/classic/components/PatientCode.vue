<script setup lang="ts">
withDefaults(
  defineProps<{
    villageCode: string | null
    villageColorHex: string | null
    /** The patient's display code from the API (village code + number), e.g. "PC0012". */
    displayId: string
    className?: string
  }>(),
  { className: '' },
)
</script>

<template>
  <span :class="['inline-flex items-center gap-2', className]">
    <span
      v-if="villageColorHex"
      class="h-3 w-3 shrink-0 rounded-full"
      :style="{ backgroundColor: villageColorHex }"
      :title="villageCode ?? undefined"
    />{{ displayId }}
  </span>
</template>
