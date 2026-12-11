<script setup lang="ts">
import { PhFloppyDisk } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { FLAGGED_INPUT_CLASSES } from '~/components/app/FlagNote.vue'
import { createVitals, updateVitals, type VitalsFields } from '~/offline/mutations/visitRecords'
import type { FlagVitalsField } from '~/utils/clinicalFlags'
import { BLOOD_PRESSURE_FLAG_LABELS, clinicalFlags, CRITICAL_THRESHOLDS, DIABETES_THRESHOLDS, flagContextFor, flaggedVitalMarks, lowHemoglobinLimit } from '~/utils/clinicalFlags'
import { FEVER_THRESHOLD_C, TACHYCARDIA_THRESHOLD_BPM } from '~/utils/vitals'

const props = defineProps<{
  visitId: string
  visitDate: string
  patient: { id?: string, name?: string, dateOfBirth: string, gender: string }
}>()

type NumberKey =
  | 'height' | 'weight' | 'temperature' | 'systolic' | 'diastolic' | 'heartRate'
  | 'hemocueCount' | 'bloodGlucoseNonFasting' | 'bloodGlucoseFasting' | 'hba1c'
// The child health assessment and puberty are recorded at registration now (RegistrationForm).
// Urinalysis is hidden from the form, but a saved urine test is still loaded and sent back unchanged.
type VitalsFormValues = Record<NumberKey, string> & {
  diabetesMellitus: string
  urineTest: string
  others: string
}

const NUMBER_KEYS: NumberKey[] = [
  'height', 'weight', 'temperature', 'systolic', 'diastolic', 'heartRate',
  'hemocueCount', 'bloodGlucoseNonFasting', 'bloodGlucoseFasting', 'hba1c',
]

const blank = (): VitalsFormValues => ({
  height: '', weight: '', temperature: '', systolic: '', diastolic: '', heartRate: '',
  hemocueCount: '', bloodGlucoseNonFasting: '', bloodGlucoseFasting: '', hba1c: '',
  diabetesMellitus: '', urineTest: '', others: '',
})

const { data: vitalData, isLoading } = useVisitVitals(() => props.visitId)
const submitting = ref(false)
// Only the first load shows the loading message: later lookups (after a save, a live refresh) leave the form alone.
const showLoading = useFirstLoad(isLoading)
const form = ref<VitalsFormValues>(blank())
const draft = useFormDraft(() => `vitals:${props.visitId}`, form)
/** What the server holds; the form is dirty when it differs. */
const saved = ref<VitalsFormValues>(blank())
const isDirty = computed(() => JSON.stringify(form.value) !== JSON.stringify(saved.value))

// Load the saved vitals (or a blank form when the visit has none yet).
watch(
  [vitalData, isLoading],
  () => {
    // While saving, the vitals appearing must not reload the form.
    if (isLoading.value || submitting.value)
      return
    // Someone else saving this visit's vitals reloads the form: what was just typed here is kept as the draft first.
    draft.flush()
    const values = blank()
    const data = vitalData.value
    if (data) {
      for (const key of NUMBER_KEYS)
        values[key] = data[key] == null ? '' : String(data[key])
      values.diabetesMellitus = data.diabetesMellitus === true ? 'true' : data.diabetesMellitus === false ? 'false' : ''
      values.urineTest = data.urineTest == null ? '' : String(data.urineTest)
      values.others = data.others == null ? '' : String(data.others)
    }
    saved.value = JSON.parse(JSON.stringify(values))
    // A draft from when child vitals and puberty were on this form still has them: they are dropped.
    const { child: _child, puberty: _puberty, ...resumed } = draft.resume(values) as VitalsFormValues & { child?: unknown, puberty?: unknown }
    form.value = { ...values, ...resumed }
  },
  { immediate: true },
)

const patientAge = computed(() => {
  const atDate = new Date(props.visitDate)
  const dob = new Date(props.patient.dateOfBirth)
  return Math.floor((atDate.getTime() - dob.getTime()) / (365.25 * 24 * 60 * 60 * 1000))
})
const showChart = computed(() => patientAge.value >= 2 && patientAge.value <= 18)

const chartHeight = computed(() => (form.value.height ? Number.parseFloat(form.value.height) : null))
const chartWeight = computed(() => (form.value.weight ? Number.parseFloat(form.value.weight) : null))

const chartGender = computed(() => (props.patient.gender === 'female' ? 'female' : 'male'))
const patientAgeMonths = computed(() => ageInMonths(props.patient.dateOfBirth, props.visitDate))

/*
 * Readings are flagged as they are typed by the same rules (severities and
 * H / L directions) as the consult page's alert bands and vitals summary
 * (utils/clinicalFlags), so a value marked here is marked the same way there.
 */
const flagContext = computed(() => flagContextFor(props.patient, props.visitDate))
const reading = (value: string) => (value === '' || Number.isNaN(Number(value)) ? null : Number(value))
const flagged = computed(() => {
  const v = form.value
  return flaggedVitalMarks(clinicalFlags({
    height: reading(v.height),
    weight: reading(v.weight),
    temperature: reading(v.temperature),
    systolic: reading(v.systolic),
    diastolic: reading(v.diastolic),
    heartRate: reading(v.heartRate),
    hemocueCount: reading(v.hemocueCount),
    bloodGlucoseFasting: reading(v.bloodGlucoseFasting),
    bloodGlucoseNonFasting: reading(v.bloodGlucoseNonFasting),
    hba1c: reading(v.hba1c),
  }, null, flagContext.value))
})
/** Input classes for a reading's flag, if any. */
const flagClass = (field: FlagVitalsField) => {
  const severity = flagged.value[field]?.severity
  return severity ? FLAGGED_INPUT_CLASSES[severity] : undefined
}

/** Why each glucose reading or the haemoglobin is flagged, from the thresholds that flagged it. */
const glucoseNote = (field: 'bloodGlucoseFasting' | 'bloodGlucoseNonFasting') =>
  flagged.value[field]?.severity === 'critical'
    ? `Very high (${CRITICAL_THRESHOLDS.glucose} mmol/L or more)`
    : `High (${field === 'bloodGlucoseFasting' ? DIABETES_THRESHOLDS.fasting : DIABETES_THRESHOLDS.nonFasting} mmol/L or more)`
const hemoglobinNote = computed(() => {
  const { age } = flagContext.value
  const severe = age < 5 ? CRITICAL_THRESHOLDS.severeAnaemia.under5 : CRITICAL_THRESHOLDS.severeAnaemia.from5
  return flagged.value.hemocueCount?.severity === 'critical'
    ? `Severely low (below ${severe} g/dL)`
    : `Low (below ${lowHemoglobinLimit(flagContext.value)} g/dL)`
})

const bloodPressureStatus = computed(() =>
  form.value.systolic !== '' && form.value.diastolic !== ''
    ? classifyBloodPressure(Number(form.value.systolic), Number(form.value.diastolic))
    : null,
)
const bmi = computed(() => computeBmi(form.value.height || null, form.value.weight || null))

const formEl = ref<HTMLFormElement>()
// Times this form for the station wait estimate.
const serviceTimer = useServiceTimer('vitals', formEl, () => form.value)

const createVitalsMutation = useOfflineMutation(createVitals)
const updateVitalsMutation = useOfflineMutation(updateVitals)
const saving = computed(() => createVitalsMutation.isPending.value || updateVitalsMutation.isPending.value)

async function submit() {
  if (saving.value || submitting.value || isLoading.value)
    return
  if (!isDirty.value) {
    toast('No changes to save.')
    return
  }
  const data = JSON.parse(JSON.stringify(form.value)) as VitalsFormValues
  // `null` marks an omitted/cleared measurement. The API expects JSON numbers.
  // Note: the PATCH endpoint only applies non-null numbers, so clearing an
  // already-saved measurement cannot be persisted (same as SaBai.Web).
  const num = (v: string) => (v ? Number(v) : null)
  const fields: VitalsFields = {
    height: num(data.height),
    weight: num(data.weight),
    temperature: num(data.temperature),
    systolic: num(data.systolic),
    diastolic: num(data.diastolic),
    heartRate: num(data.heartRate),
    hemocueCount: num(data.hemocueCount),
    diabetesMellitus: data.diabetesMellitus ? data.diabetesMellitus === 'true' : null,
    urineTest: data.urineTest || null,
    bloodGlucoseNonFasting: num(data.bloodGlucoseNonFasting),
    bloodGlucoseFasting: num(data.bloodGlucoseFasting),
    hba1c: num(data.hba1c),
    others: data.others || null,
  }

  const existingId = vitalData.value?.id
  const context = { visitId: props.visitId, patientId: props.patient.id, patientName: props.patient.name }

  submitting.value = true
  try {
    const vars = { id: existingId ?? uuidv7(), ...context, recordedAt: new Date().toISOString(), fields }
    let outcome
    try {
      outcome = existingId
        ? await updateVitalsMutation.mutateAsync(vars)
        : await createVitalsMutation.mutateAsync(vars)
    }
    catch (error) {
      toast.error(getApiErrorMessage(error, 'Couldn\'t save vitals. Try again.'))
      return
    }
    saved.value = JSON.parse(JSON.stringify(data))
    draft.clear(JSON.parse(JSON.stringify(saved.value)))
    serviceTimer.saved()
    notifySaved(outcome, 'Vitals saved.', 'vitals.save')
  }
  finally {
    submitting.value = false
  }
}

useSaveShortcut(submit)
const guard = useUnsavedChangesGuard(isDirty, { save: submit, discard: () => { form.value = draft.discard() } })

// The growth chart sits beside the panels on wide screens and spans their rows.
const CHART_ROWS = 5
</script>

<template>
  <StateMessage v-if="showLoading" kind="loading" message="Loading vitals…" />
  <form
    v-else
    ref="formEl"
    novalidate
    class="grid grid-cols-1 gap-4"
    :class="showChart && 'min-[1128px]:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]'"
    aria-label="Vitals"
    @submit.prevent="submit"
    @keydown.enter="enterMovesToNextField"
  >
    <DraftNotice
      :restored-at="draft.restoredAt.value"
      class="mb-0!"
      :class="showChart && 'min-[1128px]:col-start-1'"
      @discard="form = draft.discard()"
    />
    <!-- Units are shown inside each field, so the visible labels leave them out; the accessible name keeps them. -->
    <AppPanel title="Body measurements">
      <div class="grid grid-cols-2 gap-x-4 gap-y-3 lg:grid-cols-4">
        <FormField v-slot="{ id }" label="Height">
          <NumericInput :id="id" v-model="form.height" size="lg" unit="cm" step="0.1" aria-label="Height (cm)" :class="flagClass('height')" />
          <FlagNote v-if="flagged.height" v-bind="flagged.height">
            Below 3rd percentile
          </FlagNote>
        </FormField>
        <FormField v-slot="{ id }" label="Weight">
          <NumericInput :id="id" v-model="form.weight" size="lg" unit="kg" step="0.01" aria-label="Weight (kg)" :class="flagClass('weight')" />
          <FlagNote v-if="flagged.weight" v-bind="flagged.weight">
            Below 3rd percentile
          </FlagNote>
        </FormField>
        <FormField v-slot="{ id }" label="Body temperature">
          <NumericInput :id="id" v-model="form.temperature" size="lg" unit="°C" step="0.1" aria-label="Body temperature (°C)" :class="flagClass('temperature')" />
          <FlagNote v-if="flagged.temperature" v-bind="flagged.temperature">
            Fever (above {{ FEVER_THRESHOLD_C }} °C)
          </FlagNote>
        </FormField>
        <!-- Worked out, not typed: a dashed, grey box so it does not read as a field to fill. -->
        <div class="flex flex-col gap-1.5">
          <Label as="span" class="font-semibold">BMI</Label>
          <output class="flex h-10 items-center border border-dashed border-border bg-muted px-2.5 text-base font-semibold tabular-nums touch:h-12 touch:text-lg" aria-live="polite">
            {{ bmi }}
          </output>
        </div>
      </div>
    </AppPanel>

    <AppPanel title="Cardiovascular">
      <div class="grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-3">
        <!-- Both readings make the one blood pressure flag, so both fields carry it. -->
        <FormField v-slot="{ id }" label="Systolic blood pressure">
          <NumericInput :id="id" v-model="form.systolic" size="lg" unit="mmHg" aria-label="Systolic blood pressure (mmHg)" :class="flagClass('bloodPressure')" />
        </FormField>
        <FormField v-slot="{ id }" label="Diastolic blood pressure">
          <NumericInput :id="id" v-model="form.diastolic" size="lg" unit="mmHg" aria-label="Diastolic blood pressure (mmHg)" :class="flagClass('bloodPressure')" />
        </FormField>
        <FormField v-slot="{ id }" label="Heart rate">
          <NumericInput :id="id" v-model="form.heartRate" size="lg" unit="BPM" aria-label="Heart rate (BPM)" :class="flagClass('heartRate')" />
          <FlagNote v-if="flagged.heartRate" v-bind="flagged.heartRate">
            Tachycardia (above {{ TACHYCARDIA_THRESHOLD_BPM }} BPM)
          </FlagNote>
        </FormField>
        <FlagNote
          v-if="bloodPressureStatus && flagged.bloodPressure"
          v-bind="flagged.bloodPressure"
          :detail="describeBloodPressureThreshold(bloodPressureStatus)"
          class="col-span-full"
        >
          {{ BLOOD_PRESSURE_FLAG_LABELS[bloodPressureStatus] }}
        </FlagNote>
      </div>
    </AppPanel>

    <AppPanel title="Blood & metabolic">
      <div class="flex flex-col gap-3">
        <div class="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
          <FormField v-slot="{ id }" label="Fasting blood glucose">
            <NumericInput :id="id" v-model="form.bloodGlucoseFasting" size="lg" unit="mmol/L" step="0.01" aria-label="Fasting blood glucose (mmol/L)" :class="flagClass('bloodGlucoseFasting')" />
            <FlagNote v-if="flagged.bloodGlucoseFasting" v-bind="flagged.bloodGlucoseFasting">
              {{ glucoseNote('bloodGlucoseFasting') }}
            </FlagNote>
          </FormField>
          <FormField v-slot="{ id }" label="Non-fasting blood glucose">
            <NumericInput :id="id" v-model="form.bloodGlucoseNonFasting" size="lg" unit="mmol/L" step="0.01" aria-label="Non-fasting blood glucose (mmol/L)" :class="flagClass('bloodGlucoseNonFasting')" />
            <FlagNote v-if="flagged.bloodGlucoseNonFasting" v-bind="flagged.bloodGlucoseNonFasting">
              {{ glucoseNote('bloodGlucoseNonFasting') }}
            </FlagNote>
          </FormField>
          <FormField v-slot="{ id }" label="HbA1c level">
            <NumericInput :id="id" v-model="form.hba1c" size="lg" unit="%" step="0.01" aria-label="HbA1c level (%)" :class="flagClass('hba1c')" />
            <FlagNote v-if="flagged.hba1c" v-bind="flagged.hba1c">
              High ({{ DIABETES_THRESHOLDS.hba1c }}% or more)
            </FlagNote>
          </FormField>
          <FormField v-slot="{ id }" label="Hemocue hemoglobin count">
            <NumericInput :id="id" v-model="form.hemocueCount" size="lg" unit="g/dL" step="0.01" aria-label="Hemocue hemoglobin count (g/dL)" :class="flagClass('hemocueCount')" />
            <FlagNote v-if="flagged.hemocueCount" v-bind="flagged.hemocueCount">
              {{ hemoglobinNote }}
            </FlagNote>
          </FormField>
        </div>
        <ChoiceField v-slot="{ labelledby }" label="History of diabetes mellitus?">
          <ChoiceGroup
            v-model="form.diabetesMellitus"
            :labelledby="labelledby"
            size="default"
            :options="[{ label: 'Yes', value: 'true' }, { label: 'No', value: 'false' }]"
          />
        </ChoiceField>
      </div>
    </AppPanel>

    <AppPanel title="Additional remarks" collapsible :default-open="!!form.others">
      <FormField v-slot="{ id }" label="Additional clinical remarks">
        <Textarea :id="id" v-model="form.others" :rows="3" />
      </FormField>
    </AppPanel>

    <!-- Growth chart: after the fields on narrow screens (so opening it never pushes a field away), pinned in a side column on wide screens. Reference, so it steps back from the fields. -->
    <div
      v-if="showChart"
      class="self-start min-[1128px]:sticky min-[1128px]:top-[calc(var(--app-header-h)+var(--patient-strip-h,0px)+1rem)] min-[1128px]:col-start-2 min-[1128px]:row-span-(--chart-rows) min-[1128px]:row-start-1"
      :style="{ '--chart-rows': CHART_ROWS }"
    >
      <AppPanel
        title="Growth charts"
        description="Height (blue) and weight (red) on the NCHS chart for age and gender."
        tone="reference"
        collapsible
        collapse-key="growth-chart"
      >
        <HeightWeightChart :age="patientAge" :age-months="patientAgeMonths" :height="chartHeight" :weight="chartWeight" :gender="chartGender" />
      </AppPanel>
    </div>

    <SaveBar class="mt-0!" :class="showChart && 'min-[1128px]:col-start-1'">
      <span v-if="isDirty" class="text-xs font-semibold text-warning touch:text-sm">Unsaved changes</span>
      <Button type="submit" variant="success" :disabled="saving">
        <PhFloppyDisk aria-hidden="true" />
        {{ saving ? 'Saving…' : 'Save vitals' }}
      </Button>
    </SaveBar>
    <UnsavedChangesDialog :guard="guard" what="the vitals form" />
  </form>
</template>
