<script setup lang="ts">
import { computed, ref, type ObjectDirective } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { saBaiAPIEndpointsVillageCodesListGetEndpointQueryOptions } from '#classic/sdk-hooks'
import type { VillageCode } from '~/classic/lib/context/VillageCodeContext'
import { apiConfig } from '~/classic/lib/api/config'
import Breadcrumbs from '~/classic/components/Breadcrumbs.vue'
import { paths } from '~/classic/utils/paths'
import TableHeader from '~/classic/components/TableHeader.vue'
import TableRow from '~/classic/components/TableRow.vue'
import TableCell from '~/classic/components/TableCell.vue'
import DeleteModal from '~/classic/components/village-codes/DeleteModal.vue'
import ChangeModal from '~/classic/components/village-codes/ChangeModal.vue'
import type { FormFields } from '~/classic/types/village-codes'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'

definePageMeta({ layout: 'classic' })

// A controlled checkbox as React renders it: the `checked` attribute reflects
// the value at mount only, afterwards only the property follows the state.
const vChecked: ObjectDirective<HTMLInputElement, boolean> = {
  created(el, { value }) {
    el.defaultChecked = value
    el.checked = value
  },
  updated(el, { value }) {
    el.checked = value
  },
}

const activeForm = ref<FormFields | null>(null)
const showHidden = ref(false)
const mode = ref<'editing' | 'deleting' | null>(null)

// React: the `Content` component of this page.
const { data, isLoading } = useQuery(
  computed(() =>
    saBaiAPIEndpointsVillageCodesListGetEndpointQueryOptions(
      { query: { includeHidden: showHidden.value } },
      apiConfig,
    ),
  ),
)

const codes = computed(() => data.value?.villageCodes as VillageCode[] | undefined)

const openEdit = (code: VillageCode) => {
  mode.value = 'editing'
  activeForm.value = code
}

const openDelete = (code: VillageCode) => {
  mode.value = 'deleting'
  activeForm.value = code
}

const closeModal = () => {
  mode.value = null
  activeForm.value = null
}
</script>

<template>
  <div class="min-h-screen bg-slate-50 p-8">
    <div class="max-w-5xl">
      <Breadcrumbs
        :items="[
          { label: 'Home', href: paths.home() },
          { label: 'Settings', href: paths.settings() },
          { label: 'Village Codes' },
        ]"
      />
      <div class="flex flex-wrap justify-between items-center gap-4 mb-8">
        <h1 class="text-3xl font-bold text-slate-900">Village Codes</h1>
        <div class="flex flex-col items-center gap-3">
          <label class="flex items-center gap-2 text-sm text-slate-600 whitespace-nowrap">
            <input
              type="checkbox"
              v-checked="showHidden"
              class="rounded border-slate-300"
              @change="showHidden = ($event.target as HTMLInputElement).checked"
            />
            Show Hidden
          </label>
          <Button
            :onClick="() => (mode = 'editing')"
            colour="emerald"
            title="New Village Code"
          />
        </div>
      </div>
      <div class="max-w-5xl">
        <ChangeModal v-if="mode === 'editing'" :onClose="closeModal" :activeForm="activeForm" />
        <DeleteModal
          v-if="mode === 'deleting' && activeForm"
          :onClose="closeModal"
          :activeForm="activeForm"
        />
        <div class="bg-white rounded-xl shadow border border-slate-200 overflow-hidden">
          <LoadingSpinner v-if="isLoading" message="Loading Village Codes..." className="p-12" />
          <table v-else class="min-w-full divide-y divide-slate-200">
            <TableHeader :headers="['Code', 'Name', 'Color', 'Status', 'actions']" />
            <tbody class="divide-y divide-slate-200 bg-white">
              <TableRow v-for="code in codes" :key="code.id">
                <TableCell>{{ code.code }}</TableCell>
                <TableCell>{{ code.name }}</TableCell>
                <TableCell>
                  <div class="flex items-center gap-2">
                    <span
                      class="h-4 w-4 rounded-full border border-slate-200 shadow-sm"
                      :style="{ backgroundColor: code.colorHex }"
                    />
                    <span class="text-slate-500 font-mono text-xs">{{ code.colorHex }}</span>
                  </div>
                </TableCell>
                <TableCell>
                  <span
                    v-if="code.isVisible"
                    class="inline-flex items-center rounded-full bg-green-50 px-2 py-1 text-xs font-medium text-green-700 ring-1 ring-inset ring-green-600/20"
                  >Active</span>
                  <span
                    v-else
                    class="inline-flex items-center rounded-full bg-slate-50 px-2 py-1 text-xs font-medium text-slate-600 ring-1 ring-inset ring-slate-500/10"
                  >Hidden</span>
                </TableCell>
                <TableCell className="flex gap-2">
                  <Button :onClick="() => openEdit(code)" colour="indigo" title="Edit" />
                  <Button :onClick="() => openDelete(code)" colour="red" title="Delete" />
                </TableCell>
              </TableRow>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>
