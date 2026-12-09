<script setup lang="ts">
import { formatPatientName } from '~/utils/patient'
import { useIntervalFn } from '@vueuse/core'

/**
 * The consults this user saved today on this device, most recent first, each a
 * link back to that visit's consult, with how many there are. Renders nothing
 * until the first consult of the day is saved.
 */
const { doneConsults } = useDoneConsults()
const { user } = useCurrentUser()
const { data: patientsData } = usePatientsList()
const patientsById = computed(() => new Map((patientsData.value?.patients ?? []).map(p => [p.id, p])))

// Ticks so the list empties when the day changes.
const now = shallowRef(Date.now())
useIntervalFn(() => (now.value = Date.now()), 60_000)

const rows = computed(() =>
  doneConsultsToday(doneConsults.value, String(user.value?.id ?? ''), now.value)
    .map(entry => ({ entry, patient: patientsById.value.get(entry.patientId), time: doneConsultTime(entry) })),
)
</script>

<template>
  <AppPanel
    v-if="rows.length > 0"
    :title="`Consults done today (${rows.length})`"
    description="Consults you saved today on this device"
    collapsible
    default-open
    collapse-key="done-consults"
    flush
  >
    <ul>
      <li v-for="row in rows" :key="row.entry.visitId" class="border-b border-border last:border-b-0">
        <NuxtLink
          :to="paths.consultsDetail(row.entry.patientId, row.entry.visitId)"
          class="flex items-center gap-2.5 px-3 py-1.5 hover:bg-accent focus-visible:bg-accent touch:min-h-12 touch:py-2"
        >
          <PatientPhoto :patient-id="row.entry.patientId" :has-photo="row.patient?.hasPhoto ?? false" :size="32" alt="" />
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-semibold touch:text-base">{{ row.patient ? formatPatientName(row.patient.name) : 'Patient' }}</span>
            <span class="block truncate font-mono text-xs text-muted-foreground touch:text-sm">{{ row.patient?.displayId }}</span>
          </span>
          <span class="shrink-0 text-xs text-muted-foreground tabular-nums touch:text-sm">{{ row.time }}</span>
        </NuxtLink>
      </li>
    </ul>
  </AppPanel>
</template>
