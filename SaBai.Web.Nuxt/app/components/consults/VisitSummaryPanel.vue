<script setup lang="ts">
/**
 * Read-only vitals and vision for the visit, shown beside the consult form,
 * with the remarks entered at registration / check-in.
 */
const props = defineProps<{ patientId: string, visitId: string, registrationRemarks?: string | null }>()

// Visits cached before the field existed have none.
const registrationRemarks = computed(() => registrationRemarksOf({ registrationRemarks: props.registrationRemarks }))

const vitalsQuery = useVisitVitals(() => props.visitId)
const eyesightQuery = useVisitEyesight(() => props.visitId)
const vitals = computed(() => vitalsQuery.data.value ?? null)
const eyesight = computed(() => eyesightQuery.data.value ?? null)

const show = (v: unknown) => (v === null || v === undefined || v === '' || v === '-' ? '-' : String(v))

type SummaryRow = { label: string, value: unknown, alert?: boolean }

/** Vitals grouped as on the vitals form; a positive diabetes answer stands out. */
const vitalGroups = computed<{ title: string, rows: SummaryRow[] }[]>(() => {
  const v = vitals.value
  if (!v)
    return []
  return [
    {
      title: 'Anthropometric',
      rows: [
        { label: 'Height', value: v.height },
        { label: 'Weight', value: v.weight },
        { label: 'BMI', value: computeBmi(v.height != null ? String(v.height) : null, v.weight != null ? String(v.weight) : null) },
      ],
    },
    {
      title: 'Cardiovascular / general',
      rows: [
        { label: 'Blood pressure (systolic / diastolic) / mmHg', value: formatBloodPressure(v.systolic, v.diastolic) },
        { label: 'Heart rate', value: v.heartRate },
        { label: 'Body temperature', value: v.temperature },
        { label: 'Hemocue hemoglobin count', value: v.hemocueCount },
      ],
    },
    {
      title: 'Metabolic',
      rows: [
        { label: 'Non-fasting blood glucose', value: v.bloodGlucoseNonFasting },
        { label: 'Fasting blood glucose', value: v.bloodGlucoseFasting },
        { label: 'HbA1c', value: v.hba1c },
        { label: 'Diabetes mellitus?', value: formatDiabetes(v.diabetesMellitus ?? null), alert: v.diabetesMellitus === true },
      ],
    },
  ]
})

const nlpEyes = computed(() => eyesWithReading(eyesight.value, 'NLP'))
const hmEyes = computed(() => eyesWithReading(eyesight.value, 'HM'))
// A failed vision read must not look like "no findings"; a visit with no vision record (404) is not a failure.
const eyesightFailed = computed(() =>
  eyesightQuery.isError.value && !eyesight.value && !isNoRecordError(eyesightQuery.error.value),
)

const eyeRows = computed(() => {
  const e = eyesight.value
  if (!e)
    return []
  return [
    { label: 'Right eye', value: e.rightEyeDegree },
    { label: 'Left eye', value: e.leftEyeDegree },
    { label: 'Right eye after glasses', value: e.rightEyeDegreeAfterGlasses },
    { label: 'Left eye after glasses', value: e.leftEyeDegreeAfterGlasses },
    { label: 'Right eye pinhole', value: e.rightEyePinhole },
    { label: 'Left eye pinhole', value: e.leftEyePinhole },
  ]
})
</script>

<template>
  <StateMessage v-if="vitalsQuery.isLoading.value || eyesightQuery.isLoading.value" kind="loading" message="Loading vitals..." />
  <template v-else>
    <div
      v-if="nlpEyes.length || hmEyes.length"
      role="alert"
      data-testid="low-vision-alert"
      class="border border-destructive/40 bg-destructive/10 px-3 py-2 font-semibold text-destructive"
    >
      <p v-if="nlpEyes.length">
        No light perception (NLP): {{ nlpEyes.join(' and ') }}.
      </p>
      <p v-if="hmEyes.length">
        Hand movement only (HM): {{ hmEyes.join(' and ') }}.
      </p>
    </div>
    <AppPanel title="Vitals" flush>
      <template #actions>
        <NuxtLink
          :to="paths.vitalsDetail(props.patientId, props.visitId)"
          class="text-xs font-semibold text-primary hover:underline touch:text-sm"
        >
          {{ vitals ? 'Edit vitals →' : 'Record vitals →' }}
        </NuxtLink>
      </template>
      <StateMessage v-if="!vitals" message="No vitals recorded for this visit." />
      <template v-else>
        <section v-for="group in vitalGroups" :key="group.title" :aria-label="group.title">
          <h3 class="border-b border-border bg-muted/40 px-2 py-1 text-xs touch:text-xs font-semibold uppercase tracking-wide text-foreground">
            {{ group.title }}
          </h3>
          <dl class="grid grid-cols-2 sm:grid-cols-4">
            <div v-for="row in group.rows" :key="row.label" class="border-r border-b border-border px-2 py-1.5">
              <dt class="text-xs touch:text-xs font-semibold text-muted-foreground">
                {{ row.label }}
              </dt>
              <dd class="font-semibold tabular-nums" :class="row.alert && 'font-bold text-destructive'">
                {{ show(row.value) }}
              </dd>
            </div>
          </dl>
        </section>
        <div class="border-b border-border px-2 py-1.5">
          <p class="text-xs touch:text-xs font-semibold text-muted-foreground">
            Urinalysis diagnostics
          </p>
          <p class="whitespace-pre-wrap">
            {{ show(vitals.urineTest) }}
          </p>
        </div>
        <div class="border-b border-border px-2 py-1.5" data-testid="registration-remarks">
          <p class="text-xs touch:text-xs font-semibold text-muted-foreground">
            Registration remarks
          </p>
          <p class="whitespace-pre-wrap">
            {{ show(registrationRemarks) }}
          </p>
        </div>
        <div class="px-2 py-1.5">
          <p class="text-xs touch:text-xs font-semibold text-muted-foreground">
            Additional clinical remarks
          </p>
          <p class="whitespace-pre-wrap">
            {{ show(vitals.others) }}
          </p>
        </div>
      </template>
      <div v-if="!vitals && registrationRemarks" class="border-t border-border px-2 py-1.5" data-testid="registration-remarks">
        <p class="text-xs touch:text-xs font-semibold text-muted-foreground">
          Registration remarks
        </p>
        <p class="whitespace-pre-wrap">
          {{ registrationRemarks }}
        </p>
      </div>
    </AppPanel>
    <AppPanel title="Vision" flush>
      <template #actions>
        <NuxtLink
          :to="paths.visionUpdateGlasses(props.patientId, props.visitId)"
          class="text-xs font-semibold text-primary hover:underline touch:text-sm"
        >
          {{ eyesight ? 'Edit vision →' : 'Record vision →' }}
        </NuxtLink>
      </template>
      <StateMessage v-if="eyesightFailed" kind="error" message="Couldn't load the vision record, so HM and NLP findings can't be checked." />
      <StateMessage v-else-if="!eyesight" message="No vision recorded for this visit." />
      <dl v-else class="grid grid-cols-2 sm:grid-cols-4">
        <div v-for="row in eyeRows" :key="row.label" class="border-r border-b border-border px-2 py-1.5">
          <dt class="text-xs touch:text-xs font-semibold text-muted-foreground">
            {{ row.label }}
          </dt>
          <dd class="font-mono font-semibold">
            {{ show(row.value) }}
          </dd>
        </div>
      </dl>
    </AppPanel>
  </template>
</template>
