<script setup lang="ts">
import { computed } from 'vue'
import { calculateAge, formatPatientNameWithId } from '~/classic/lib/utils/patient'
import PatientPhoto from '~/classic/components/PatientPhoto.vue'
import PatientCode from '~/classic/components/PatientCode.vue'
import type { SaBaiAPIEndpointsPatientsListGetItem } from '@sabai/sdk/types'
import { paths } from '~/classic/utils/paths'

const props = withDefaults(
  defineProps<{
    patient: SaBaiAPIEndpointsPatientsListGetItem
    onSelect: () => void
    linkPath?: string
  }>(),
  { linkPath: undefined },
)

const to = computed(() => props.linkPath ?? paths.patientDetail(props.patient.id))
</script>

<template>
  <NuxtLink
    :to="to"
    class="flex items-center gap-3 text-sm text-neutral-700 px-2 py-2 rounded bg-white border border-neutral-100 hover:bg-neutral-75"
    @click="onSelect()"
  >
    <PatientPhoto
      :patient-id="patient.id"
      :has-photo="patient.hasPhoto"
      :height="40"
      :width="40"
      class-name="rounded-lg border border-slate-200"
    />
    <div class="flex min-w-0 flex-col">
      <span class="font-medium truncate">{{ formatPatientNameWithId(patient.displayId, patient.name) }}</span>
      <span class="flex items-center gap-1 text-xs text-neutral-700">
        ID:
        <PatientCode
          :village-code="patient.villageCode"
          :village-color-hex="null"
          :display-id="patient.displayId"
        />
        • {{ calculateAge(patient.dateOfBirth) }} yrs • {{ patient.gender }}
      </span>
    </div>
  </NuxtLink>
</template>
