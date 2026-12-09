<script setup lang="ts">
import { PhNotePencil } from '@phosphor-icons/vue'
import { useIntervalFn } from '@vueuse/core'

/**
 * Consults this user recently opened or saved on this device, most recent
 * first, each a link back to that visit's consult. The one on screen is left
 * out. Renders nothing while there is no other consult to go back to.
 */
const props = defineProps<{
  /** The visit whose consult is open now. */
  currentVisitId?: string | null
}>()

const { recentConsults } = useRecentConsults()
const { data: patientsData } = usePatientsList()
const patientsById = computed(() => new Map((patientsData.value?.patients ?? []).map(p => [p.id, p])))

const now = shallowRef(new Date())
useIntervalFn(() => (now.value = new Date()), 60_000)

const rows = computed(() =>
  recentConsults.value
    .filter(entry => entry.visitId !== props.currentVisitId)
    .flatMap((entry) => {
      // A patient deleted since, or not on this device's list, has no row.
      const patient = patientsById.value.get(entry.patientId)
      return patient ? [{ entry, patient, when: describeRecentConsult(entry, now.value) }] : []
    }),
)
</script>

<template>
  <AppPanel
    v-if="rows.length > 0"
    :title="`Recent consults (${rows.length})`"
    description="Consults you opened or edited on this device"
    collapsible
    default-open
    collapse-key="recent-consults"
    flush
  >
    <ul>
      <li v-for="row in rows" :key="row.entry.visitId" class="border-b border-border last:border-b-0">
        <NuxtLink
          :to="paths.consultsDetail(row.patient.id, row.entry.visitId)"
          class="flex items-center gap-2.5 px-3 py-1.5 hover:bg-accent focus-visible:bg-accent touch:min-h-12 touch:py-2"
        >
          <PatientPhoto :patient-id="row.patient.id" :has-photo="row.patient.hasPhoto" :size="32" alt="" />
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-semibold touch:text-base">{{ row.patient.name }}</span>
            <span class="block truncate font-mono text-xs text-muted-foreground touch:text-sm">{{ row.patient.displayId }}</span>
          </span>
          <span class="flex shrink-0 items-center gap-1 text-xs text-muted-foreground tabular-nums touch:text-sm">
            <PhNotePencil v-if="row.entry.editedAt !== undefined" class="size-3.5" aria-hidden="true" />
            {{ row.when }}
          </span>
        </NuxtLink>
      </li>
    </ul>
  </AppPanel>
</template>
