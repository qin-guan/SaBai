<script setup lang="ts">
import { PhFloppyDisk, PhWarning } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { createVitals, updateVitals, type VitalsFields } from '~/offline/mutations/visitRecords'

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
const loaded = ref(false)
const submitting = ref(false)
// Only the first load shows the loading message: later lookups (after a save) leave the form alone.
const showLoading = computed(() => !loaded.value && isLoading.value)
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
    loaded.value = true
  },
  { immediate: true },
)

const FLAG_FIELD_CLASS = 'border-destructive bg-destructive-subtle text-destructive font-semibold'

const patientAge = computed(() => {
  const atDate = new Date(props.visitDate)
  const dob = new Date(props.patient.dateOfBirth)
  return Math.floor((atDate.getTime() - dob.getTime()) / (365.25 * 24 * 60 * 60 * 1000))
})
const showChart = computed(() => patientAge.value >= 2 && patientAge.value <= 18)

const chartHeight = computed(() => (form.value.height ? Number.parseFloat(form.value.height) : null))
const chartWeight = computed(() => (form.value.weight ? Number.parseFloat(form.value.weight) : null))

const chartGender = computed(() => (props.patient.gender === 'female' ? 'female' : 'male'))
// Highlighted when below the 3rd percentile of the CDC chart for the patient's age and gender.
const patientAgeMonths = computed(() => ageInMonths(props.patient.dateOfBirth, props.visitDate))
const heightBelowP3 = computed(() => isBelowP3Months('height', chartGender.value, patientAgeMonths.value, chartHeight.value))
const weightBelowP3 = computed(() => isBelowP3Months('weight', chartGender.value, patientAgeMonths.value, chartWeight.value))
const fever = computed(() => isFever(form.value.temperature === '' ? null : Number(form.value.temperature)))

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

const diabetesLabelId = useId()

// The growth chart sits beside the panels on wide screens and spans their rows.
const CHART_ROWS = 5
</script>

<template>
  <StateMessage v-if="showLoading" kind="loading" message="Loading vitals…" />
  <form
    v-else
    ref="formEl"
    novalidate
    class="grid grid-cols-1 gap-3"
    :class="showChart && 'min-[1128px]:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]'"
    aria-label="Vitals"
    @submit.prevent="submit"
    @keydown.enter="enterMovesToNextField"
  >
    <DraftNotice
      :restored-at="draft.restoredAt.value"
      :class="showChart && 'min-[1128px]:col-start-1'"
      @discard="form = draft.discard()"
    />
    <AppPanel title="Body measurements">
      <div class="grid grid-cols-2 items-end gap-3 lg:grid-cols-4">
        <FormField v-slot="{ id }" label="Height (cm)">
          <NumericInput :id="id" size="lg" v-model="form.height" unit="cm" step="0.1" :class="heightBelowP3 && FLAG_FIELD_CLASS" />
          <p v-if="heightBelowP3" class="text-xs font-semibold text-destructive touch:text-sm" role="status">Below 3rd percentile</p>
        </FormField>
        <FormField v-slot="{ id }" label="Weight (kg)">
          <NumericInput :id="id" size="lg" v-model="form.weight" unit="kg" step="0.01" :class="weightBelowP3 && FLAG_FIELD_CLASS" />
          <p v-if="weightBelowP3" class="text-xs font-semibold text-destructive touch:text-sm" role="status">Below 3rd percentile</p>
        </FormField>
        <FormField v-slot="{ id }" label="Body temperature (°C)">
          <NumericInput :id="id" size="lg" v-model="form.temperature" unit="°C" step="0.1" :class="fever && FLAG_FIELD_CLASS" />
          <p v-if="fever" class="text-xs font-semibold text-destructive touch:text-sm" role="status">Fever (above {{ FEVER_THRESHOLD_C }} °C)</p>
        </FormField>
        <div class="flex flex-col gap-1">
          <span class="text-xs font-semibold touch:text-sm">BMI</span>
          <output class="flex h-10 items-center touch:h-12 touch:text-lg border border-dashed border-border bg-muted px-2.5 text-base font-semibold tabular-nums" aria-live="polite">
            {{ bmi }}
          </output>
        </div>
      </div>
    </AppPanel>

    <AppPanel title="Cardiovascular">
      <div class="grid grid-cols-2 items-end gap-3 md:grid-cols-3">
        <FormField v-slot="{ id }" label="Systolic blood pressure (mmHg)">
          <NumericInput :id="id" size="lg" v-model="form.systolic" unit="mmHg" />
        </FormField>
        <FormField v-slot="{ id }" label="Diastolic blood pressure (mmHg)">
          <NumericInput :id="id" size="lg" v-model="form.diastolic" unit="mmHg" />
        </FormField>
        <FormField v-slot="{ id }" label="Heart rate (BPM)">
          <NumericInput :id="id" size="lg" v-model="form.heartRate" unit="BPM" />
        </FormField>
      </div>
      <div v-if="bloodPressureStatus" class="mt-3 flex flex-wrap items-center gap-2" role="status">
        <span
          class="inline-flex items-center gap-1 border px-2 py-0.5 text-xs font-bold touch:text-sm"
          :class="bloodPressureStatus === 'Pre-HTN'
            ? 'border-warning-border bg-warning-subtle text-warning'
            : 'border-destructive/40 bg-destructive-subtle text-destructive'"
        >
          <PhWarning class="size-4" aria-hidden="true" />
          {{ bloodPressureStatus }}
        </span>
        <span class="text-xs text-muted-foreground touch:text-sm">{{ describeBloodPressureThreshold(bloodPressureStatus) }}</span>
      </div>
    </AppPanel>

    <AppPanel title="Blood & metabolic">
      <!-- Two a row even on phones: the numbers are short, and it halves the scroll. -->
      <div class="grid grid-cols-2 items-end gap-3">
        <FormField v-slot="{ id }" label="Fasting blood glucose (mmol/L)">
          <NumericInput :id="id" size="lg" v-model="form.bloodGlucoseFasting" unit="mmol/L" step="0.01" />
        </FormField>
        <FormField v-slot="{ id }" label="Non-fasting blood glucose (mmol/L)">
          <NumericInput :id="id" size="lg" v-model="form.bloodGlucoseNonFasting" unit="mmol/L" step="0.01" />
        </FormField>
        <FormField v-slot="{ id }" label="HbA1c level (%)">
          <NumericInput :id="id" size="lg" v-model="form.hba1c" unit="%" step="0.01" />
        </FormField>
        <FormField v-slot="{ id }" label="Hemocue hemoglobin count (g/dL)">
          <NumericInput :id="id" size="lg" v-model="form.hemocueCount" unit="g/dL" step="0.01" />
        </FormField>
      </div>
      <div class="mt-3 flex flex-col gap-1">
        <span :id="diabetesLabelId" class="text-xs font-semibold touch:text-sm">History of diabetes mellitus?</span>
        <ChoiceGroup
          v-model="form.diabetesMellitus"
          :labelledby="diabetesLabelId"
          size="default"
          :options="[{ label: 'Yes', value: 'true' }, { label: 'No', value: 'false' }]"
        />
      </div>
    </AppPanel>

    <AppPanel title="Additional remarks" collapsible :default-open="!!form.others">
      <FormField v-slot="{ id }" label="Additional clinical remarks">
        <Textarea :id="id" v-model="form.others" :rows="3" />
      </FormField>
    </AppPanel>

    <!-- Growth chart: after the fields on narrow screens (so opening it never pushes a field away), pinned in a side column on wide screens. -->
    <div
      v-if="showChart"
      class="self-start min-[1128px]:sticky min-[1128px]:top-16 min-[1128px]:col-start-2 min-[1128px]:row-span-(--chart-rows) min-[1128px]:row-start-1"
      :style="{ '--chart-rows': CHART_ROWS }"
    >
      <AppPanel
        title="Growth charts"
        description="Height (blue) and weight (red) on the NCHS chart for age and gender."
        collapsible
        collapse-key="growth-chart"
      >
        <HeightWeightChart :age="patientAge" :age-months="patientAgeMonths" :height="chartHeight" :weight="chartWeight" :gender="chartGender" />
      </AppPanel>
    </div>

    <SaveBar :class="showChart && 'min-[1128px]:col-start-1'">
      <span v-if="isDirty" class="text-xs font-semibold text-warning touch:text-sm">Unsaved changes</span>
      <Button type="submit" variant="success" :disabled="saving">
        <PhFloppyDisk aria-hidden="true" />
        {{ saving ? 'Saving…' : 'Save vitals' }}
      </Button>
    </SaveBar>
    <UnsavedChangesDialog :guard="guard" what="the vitals form" />
  </form>
</template>
