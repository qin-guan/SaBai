<script lang="ts">
/** The visit's vitals as the summary panel already loaded them. */
export type FlaggedVitals = {
  /** Vitals record id, used to read the child vitals recorded against it. */
  id: string
  systolic?: number | null
  diastolic?: number | null
  temperature?: number | null
  heartRate?: number | null
  height?: number | null
  weight?: number | null
}
</script>

<script setup lang="ts">
import { computed } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { HiExclamationTriangle } from '~/classic/icons'
import {
  saBaiAPIEndpointsChildVitalsGetByVitalsGetEndpointQueryOptions,
  saBaiAPIEndpointsPubertyGetByVitalsGetEndpointQueryOptions,
} from '#classic/sdk-hooks'
import { withNoRecordAsNull } from '~/utils/apiErrors'
import type { SaBaiAPIDomainGenderKey } from '@sabai/sdk/types'
import { apiConfig } from '~/classic/lib/api/config'
import { PUBERTY_ITEMS_BY_GENDER } from '~/classic/lib/constants/puberty'
import {
  collectVitalClinicalFlags,
  formatScoliosisFlag,
} from '~/classic/lib/utils/vitals'

type ScreeningAnswer = {
  id: string
  label: string
  value: 'Yes' | 'No'
  flagged: boolean
}

/**
 * Clinical flags shown above vitals on the consults page: abnormal vitals
 * thresholds plus the registration scoliosis / pallor / puberty yes-no answers.
 * Puberty "Yes" is shown for context and is not an abnormal flag.
 */
const props = defineProps<{
  vitals: FlaggedVitals | null
  visitDate: Date | string
  patient: { dateOfBirth: Date | string; gender: SaBaiAPIDomainGenderKey }
}>()

const vitalsId = computed(() => props.vitals?.id ?? '')
const childVitalsQuery = useQuery(
  computed(() => ({
    ...withNoRecordAsNull(saBaiAPIEndpointsChildVitalsGetByVitalsGetEndpointQueryOptions(
      { path: { vitalsId: vitalsId.value } },
      apiConfig,
    )),
    enabled: vitalsId.value.length > 0,
    // The API errors when no child vitals were recorded: that is "absent".
    retry: false,
  })),
)
const childVitals = computed(() => childVitalsQuery.data.value ?? null)
const pubertyQuery = useQuery(
  computed(() => ({
    ...withNoRecordAsNull(saBaiAPIEndpointsPubertyGetByVitalsGetEndpointQueryOptions(
      { path: { vitalsId: vitalsId.value } },
      apiConfig,
    )),
    enabled: vitalsId.value.length > 0,
    // The API errors when no puberty assessment was recorded: that is "absent".
    retry: false,
  })),
)
const puberty = computed(() => pubertyQuery.data.value ?? null)

const vitalFlags = computed(() =>
  collectVitalClinicalFlags({
    systolic: props.vitals?.systolic,
    diastolic: props.vitals?.diastolic,
    temperature: props.vitals?.temperature,
    heartRate: props.vitals?.heartRate,
    height: props.vitals?.height,
    weight: props.vitals?.weight,
    dateOfBirth: props.patient.dateOfBirth,
    gender: props.patient.gender,
    asOf: new Date(props.visitDate),
  }),
)

const screeningAnswers = computed(() => {
  const answers: ScreeningAnswer[] = []

  const scoliosis = formatScoliosisFlag(childVitals.value?.scoliosis)
  if (scoliosis) {
    answers.push({
      id: 'scoliosis',
      label: 'Scoliosis',
      value: scoliosis,
      flagged: scoliosis === 'Yes',
    })
  }

  if (childVitals.value?.pallor != null) {
    answers.push({
      id: 'pallor',
      label: 'Pallor',
      value: childVitals.value.pallor ? 'Yes' : 'No',
      flagged: childVitals.value.pallor === true,
    })
  }

  if (puberty.value) {
    const items =
      PUBERTY_ITEMS_BY_GENDER[props.patient.gender as 'male' | 'female'] ?? []
    for (const item of items) {
      const value = puberty.value[item.flag]
      if (value == null) continue
      // Puberty answers are shown for context; Yes is not treated as abnormal.
      answers.push({
        id: item.flag,
        label: item.label,
        value: value ? 'Yes' : 'No',
        flagged: false,
      })
    }
  }
  return answers
})
</script>

<template>
  <section
    v-if="!(vitalFlags.length === 0 && screeningAnswers.length === 0)"
    class="space-y-4"
    aria-label="Clinical flags"
  >
    <h2 class="text-base font-bold text-slate-900">Clinical Flags</h2>

    <div v-if="vitalFlags.length > 0" class="flex flex-wrap gap-2">
      <span
        v-for="flag in vitalFlags"
        :key="flag.id"
        :class="[
          'inline-flex items-center rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset',
          flag.severity === 'warning'
            ? 'bg-warning-subtle text-warning'
            : 'bg-danger-subtle text-danger',
        ]"
        :title="flag.detail"
      >
        <HiExclamationTriangle aria-hidden="true" class="mr-1 h-4 w-4" />
        {{ flag.label }}
      </span>
    </div>

    <div v-if="screeningAnswers.length > 0" class="space-y-2">
      <p class="text-sm font-bold text-slate-600">
        Registration Screening
      </p>
      <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div
          v-for="answer in screeningAnswers"
          :key="answer.id"
          class="flex items-center justify-between gap-3 rounded bg-slate-100 px-3 py-2 text-sm"
        >
          <span class="font-medium text-slate-900">{{ answer.label }}</span>
          <span
            :class="[
              'inline-flex items-center gap-1 font-semibold',
              answer.flagged ? 'text-danger' : 'text-slate-700',
            ]"
          >
            <HiExclamationTriangle v-if="answer.flagged" aria-hidden="true" class="h-4 w-4" />
            {{ answer.value }}
          </span>
        </div>
      </div>
    </div>
  </section>
</template>
