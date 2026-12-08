<script setup lang="ts">
import { computed, ref } from 'vue'
import { useVillageCode } from '~/classic/lib/context/VillageCodeContext'
import { useClickOutside } from '~/classic/hooks/useClickOutside'
import { HiChevronDown } from '~/classic/icons'

const {
  selectedVillageCodeId,
  setSelectedVillageCodeId,
  villageCodes,
  isLoading,
} = useVillageCode()

const isOpen = ref(false)
const dropdownRef = useClickOutside<HTMLDivElement>(() => {
  isOpen.value = false
})

const selectedVillage = computed(() =>
  villageCodes.value?.find(v => v.id === selectedVillageCodeId.value),
)

const handleVillageSelect = (villageId: string) => {
  setSelectedVillageCodeId(villageId)
  isOpen.value = false
}
</script>

<template>
  <div v-if="isLoading" class="relative w-52 min-w-52 max-w-52">
    <div class="flex items-center gap-2 px-3 py-2 bg-white rounded-lg border border-slate-200">
      <span class="text-sm text-slate-600">Loading...</span>
    </div>
  </div>

  <div v-else-if="!villageCodes || villageCodes.length === 0" class="relative w-52 min-w-52 max-w-52">
    <div class="px-3 py-2 bg-amber-50 text-amber-700 rounded-lg border border-amber-200 text-sm">
      No villages available
    </div>
  </div>

  <div v-else ref="dropdownRef" class="relative w-52 min-w-52 max-w-52">
    <div class="text-xs text-slate-500 mb-3 px-1 text-white">
      Village for new patients &amp; visits
    </div>
    <button
      class="w-full flex items-center gap-2 px-3 py-2 bg-white rounded-lg border border-slate-200 hover:border-slate-300 transition-colors"
      @click="isOpen = !isOpen"
    >
      <template v-if="selectedVillage">
        <div
          class="w-3 h-3 rounded-full"
          :style="{ backgroundColor: selectedVillage.colorHex }"
        />
        <span class="text-sm font-medium text-slate-700">{{ selectedVillage.name }}</span>
      </template>
      <span v-else class="text-sm text-slate-500">Select Village</span>
      <HiChevronDown
        :class="['w-4 h-4 text-slate-500 transition-transform ml-auto', isOpen && 'rotate-180']"
      />
    </button>

    <div
      v-if="isOpen"
      class="absolute top-full left-0 w-full bg-white rounded-lg border shadow-lg z-50 p-1"
    >
      <button
        v-for="village in villageCodes"
        :key="village.id"
        :class="['w-full flex items-center gap-2 px-3 py-2 rounded-md hover:bg-slate-50', selectedVillageCodeId === village.id && 'bg-slate-50']"
        @click="handleVillageSelect(village.id)"
      >
        <div
          class="w-3 h-3 rounded-full"
          :style="{ backgroundColor: village.colorHex }"
        />
        <span class="text-sm font-medium">{{ village.name }}</span>
        <span class="text-xs text-slate-500 ml-auto">{{ village.code }}</span>
      </button>
    </div>
  </div>
</template>
