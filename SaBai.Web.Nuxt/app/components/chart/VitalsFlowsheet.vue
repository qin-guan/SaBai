<script setup lang="ts">
/**
 * Every visit's vitals side by side, one column per visit (newest first) and
 * one row per measurement, like an EHR flowsheet: trends and the odd reading
 * out are visible at a glance. Readings past the thresholds in `utils/vitals`
 * are bold red (and read "abnormal" to screen readers). Hidden for roles the
 * API does not let read vitals, so they never see a failed request.
 */
const props = withDefaults(defineProps<{
  patientId: string
  /** The visit being worked on: its column is marked "This visit". */
  currentVisitId?: string
  collapsible?: boolean
  collapseKey?: string
  defaultOpen?: boolean
}>(), { defaultOpen: true })

const { user } = useCurrentUser()
const canRead = computed(() => hasAnyRole(user.value?.roles, VITALS_READ_ROLES))

const { data: visitsData, isLoading: visitsLoading, isError: visitsError } = usePatientVisits(() => props.patientId)
const { data: vitals, isLoading: vitalsLoading, isError: vitalsError } = usePatientVitals(
  () => props.patientId,
  { enabled: canRead },
)

const isLoading = computed(() => visitsLoading.value || vitalsLoading.value)
const isError = computed(() => (visitsError.value && !visitsData.value) || (vitalsError.value && !vitals.value))
const sheet = computed(() => buildVitalsFlowsheet(visitsData.value?.visits ?? [], vitals.value ?? []))
</script>

<template>
  <AppPanel
    v-if="canRead"
    title="Vitals over time"
    :collapsible="props.collapsible"
    :collapse-key="props.collapseKey"
    :default-open="props.defaultOpen"
    flush
  >
    <StateMessage v-if="isLoading" kind="loading" message="Loading vitals…" />
    <StateMessage v-else-if="isError" kind="error" message="Couldn't load the vitals." />
    <StateMessage v-else-if="sheet.rows.length === 0" message="No vitals recorded yet." />
    <!-- Scrolls inside the panel so a long history never widens the page; focusable so the keyboard can scroll it. -->
    <div
      v-else
      class="overflow-x-auto"
      role="region"
      aria-label="Vitals over time, scrolls sideways"
      tabindex="0"
    >
      <table class="w-full border-collapse text-sm tabular-nums touch:text-base">
        <caption class="sr-only">
          Vitals recorded at each visit, newest visit first. Readings outside the normal range are marked abnormal.
        </caption>
        <thead>
          <tr class="bg-band text-chrome">
            <th scope="col" class="sticky left-0 z-[1] min-w-28 border-b border-input bg-band px-3 py-2 text-left font-semibold">
              Measurement
            </th>
            <th
              v-for="column in sheet.columns"
              :key="column.visitId"
              scope="col"
              class="whitespace-nowrap border-b border-input px-3 py-2 text-right font-semibold"
              :class="column.visitId === props.currentVisitId && 'bg-accent text-accent-foreground'"
              :aria-current="column.visitId === props.currentVisitId ? 'true' : undefined"
            >
              {{ column.label }}
              <span v-if="column.visitId === props.currentVisitId" class="block text-[0.875rem] font-bold">This visit</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in sheet.rows" :key="row.key" class="border-b border-border last:border-b-0">
            <th scope="row" class="sticky left-0 z-[1] whitespace-nowrap border-r border-border bg-card px-3 py-1.5 text-left font-semibold">
              {{ row.label }}
              <span class="font-normal text-muted-foreground">({{ row.unit }})</span>
            </th>
            <td
              v-for="(cell, index) in row.cells"
              :key="sheet.columns[index]!.visitId"
              class="whitespace-nowrap px-3 py-1.5 text-right text-base font-semibold touch:text-lg"
              :class="[
                cell?.abnormal && 'font-extrabold text-destructive',
                sheet.columns[index]!.visitId === props.currentVisitId && 'bg-accent/40',
              ]"
            >
              <template v-if="cell">
                {{ cell.text }}
                <span v-if="cell.abnormal" class="sr-only">(abnormal)</span>
              </template>
              <template v-else>
                <span aria-hidden="true" class="text-muted-foreground">-</span>
                <span class="sr-only">Not recorded</span>
              </template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </AppPanel>
</template>
