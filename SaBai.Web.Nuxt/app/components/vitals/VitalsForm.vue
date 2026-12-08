<script setup lang="ts">
import { PhFloppyDisk, PhWarning } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  createChildVitals,
  createPuberty,
  createVitals,
  updateChildVitals,
  updatePuberty,
  updateVitals,
  type VitalsFields,
} from '~/offline/mutations/visitRecords'
import {
  blankChildVitals,
  blankPuberty,
  childVitalsFields,
  childVitalsValues,
  isBlank,
  pubertyErrors,
  pubertyFields,
  pubertySignsFor,
  pubertyValues,
  showChildVitals,
  showPuberty,
  type ChildVitalsValues,
  type PubertyValues,
} from '~/utils/childVitals'

const props = defineProps<{
  visitId: string
  visitDate: string
  patient: { id?: string, name?: string, dateOfBirth: string, gender: string }
}>()

type NumberKey =
  | 'height' | 'weight' | 'temperature' | 'systolic' | 'diastolic' | 'heartRate'
  | 'hemocueCount' | 'bloodGlucoseNonFasting' | 'bloodGlucoseFasting' | 'hba1c'
type VitalsFormValues = Record<NumberKey, string> & {
  diabetesMellitus: string
  urineTest: string
  others: string
  /** Child vitals and puberty are separate records on the server; saved after the vitals. */
  child: ChildVitalsValues
  puberty: PubertyValues
}

const NUMBER_KEYS: NumberKey[] = [
  'height', 'weight', 'temperature', 'systolic', 'diastolic', 'heartRate',
  'hemocueCount', 'bloodGlucoseNonFasting', 'bloodGlucoseFasting', 'hba1c',
]

const blank = (): VitalsFormValues => ({
  height: '', weight: '', temperature: '', systolic: '', diastolic: '', heartRate: '',
  hemocueCount: '', bloodGlucoseNonFasting: '', bloodGlucoseFasting: '', hba1c: '',
  diabetesMellitus: '', urineTest: '', others: '',
  child: blankChildVitals(),
  puberty: blankPuberty(),
})

const { data: vitalData, isLoading: vitalsLoading } = useVisitVitals(() => props.visitId)
const vitalsId = computed(() => vitalData.value?.id)
const { data: childData, isPending: childPending } = useVitalsChildVitals(vitalsId)
const { data: pubertyData, isPending: pubertyPending } = useVitalsPuberty(vitalsId)
// A saved vitals record may have child vitals / puberty: wait for them (a 404 settles as "none yet").
const isLoading = computed(() =>
  vitalsLoading.value || (!!vitalsId.value && (childPending.value || pubertyPending.value)),
)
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
  [vitalData, childData, pubertyData, isLoading],
  () => {
    // While saving, the vitals appearing (and its child vitals being looked up) must not reload the form.
    if (isLoading.value || submitting.value)
      return
    const values = blank()
    const data = vitalData.value
    if (data) {
      for (const key of NUMBER_KEYS)
        values[key] = data[key] == null ? '' : String(data[key])
      values.diabetesMellitus = data.diabetesMellitus === true ? 'true' : data.diabetesMellitus === false ? 'false' : ''
      values.urineTest = data.urineTest == null ? '' : String(data.urineTest)
      values.others = data.others == null ? '' : String(data.others)
    }
    values.child = childVitalsValues(childData.value)
    values.puberty = pubertyValues(pubertyData.value)
    saved.value = JSON.parse(JSON.stringify(values))
    const resumed = draft.resume(values)
    // A draft from before child vitals and puberty were on this form lacks them.
    form.value = {
      ...resumed,
      child: { ...values.child, ...resumed.child },
      puberty: { ...values.puberty, ...resumed.puberty },
    }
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
// Offered by age at the visit; a record that already has answers stays visible whatever the age.
const showChildPanel = computed(() => showChildVitals(patientAge.value) || !isBlank(saved.value.child))
const showPubertyPanel = computed(() => showPuberty(patientAge.value) || !isBlank(saved.value.puberty))
const pubertySigns = computed(() => pubertySignsFor(props.patient.gender))
const pubertyFormErrors = computed(() => (showPubertyPanel.value ? pubertyErrors(form.value.puberty) : {}))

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
const createChildMutation = useOfflineMutation(createChildVitals)
const updateChildMutation = useOfflineMutation(updateChildVitals)
const createPubertyMutation = useOfflineMutation(createPuberty)
const updatePubertyMutation = useOfflineMutation(updatePuberty)
const saving = computed(() => createVitalsMutation.isPending.value || updateVitalsMutation.isPending.value)

/** The vitals measurements of the form, without the child vitals and puberty records. */
function vitalsOnly(values: VitalsFormValues) {
  const { child: _child, puberty: _puberty, ...rest } = values
  return rest
}

async function submit() {
  if (saving.value || submitting.value || isLoading.value)
    return
  if (!isDirty.value) {
    toast('No form field changed!')
    return
  }
  if (Object.keys(pubertyFormErrors.value).length > 0) {
    toast.error('Please check the puberty ages before saving.')
    await nextTick()
    focusFirstInvalid(formEl.value)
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

  // Which records changed: child vitals and puberty only count once something was answered (or there is a saved record to change).
  const vitalsChanged = JSON.stringify(vitalsOnly(data)) !== JSON.stringify(vitalsOnly(saved.value))
  const childChanged = JSON.stringify(data.child) !== JSON.stringify(saved.value.child) && (!!childData.value || !isBlank(data.child))
  const pubertyChanged = JSON.stringify(data.puberty) !== JSON.stringify(saved.value.puberty) && (!!pubertyData.value || !isBlank(data.puberty))
  const existingId = vitalData.value?.id
  // Child vitals and puberty hang off a vitals record, so a visit without one gets one first.
  const saveVitals = vitalsChanged || (!existingId && (childChanged || pubertyChanged))
  const vitalsRecordId = existingId ?? uuidv7()
  const context = { visitId: props.visitId, patientId: props.patient.id, patientName: props.patient.name }

  submitting.value = true
  try {
    let outcome
    let message = 'Vitals saved successfully!'
    if (saveVitals) {
      const vars = { id: vitalsRecordId, ...context, recordedAt: new Date().toISOString(), fields }
      try {
        outcome = existingId
          ? await updateVitalsMutation.mutateAsync(vars)
          : await createVitalsMutation.mutateAsync(vars)
      }
      catch (error) {
        toast.error(getApiErrorMessage(error, 'Failed to save vitals.'))
        return
      }
      saved.value = { ...saved.value, ...vitalsOnly(data) }
    }

    if (childChanged) {
      const vars = { id: childData.value?.id ?? uuidv7(), vitalsId: vitalsRecordId, ...context, fields: childVitalsFields(data.child) }
      try {
        outcome = childData.value
          ? await updateChildMutation.mutateAsync(vars)
          : await createChildMutation.mutateAsync(vars)
        saved.value = { ...saved.value, child: data.child }
        if (!saveVitals)
          message = 'Child vitals saved successfully!'
      }
      catch (error) {
        toast.error(getApiErrorMessage(error, 'Failed to save child vitals.'))
      }
    }
    if (pubertyChanged) {
      const vars = { id: pubertyData.value?.id ?? uuidv7(), vitalsId: vitalsRecordId, ...context, fields: pubertyFields(data.puberty) }
      try {
        outcome = pubertyData.value
          ? await updatePubertyMutation.mutateAsync(vars)
          : await createPubertyMutation.mutateAsync(vars)
        saved.value = { ...saved.value, puberty: data.puberty }
        if (!saveVitals && !childChanged)
          message = 'Puberty assessment saved successfully!'
      }
      catch (error) {
        toast.error(getApiErrorMessage(error, 'Failed to save the puberty assessment.'))
      }
    }

    // What did save is the new baseline (and no draft); anything that failed stays unsaved in the form.
    draft.clear(JSON.parse(JSON.stringify(saved.value)))
    if (outcome) {
      serviceTimer.saved()
      notifySaved(outcome, message)
    }
  }
  finally {
    submitting.value = false
  }
}

useSaveShortcut(submit)
const guard = useUnsavedChangesGuard(isDirty, { save: submit, discard: () => { form.value = draft.discard() } })

const diabetesLabelId = useId()
const pallorLabelId = useId()
const pubertyLabelIds = Object.fromEntries(
  (['pubarche', 'thelarche', 'menarche', 'voiceChange', 'testicularGrowth'] as const).map(sign => [sign, useId()]),
) as Record<'pubarche' | 'thelarche' | 'menarche' | 'voiceChange' | 'testicularGrowth', string>
const YES_NO = [{ label: 'Yes', value: 'true' }, { label: 'No', value: 'false' }]

const CHILD_FINDINGS = [
  { key: 'grossMotor', label: 'Gross Motor' },
  { key: 'redReflex', label: 'Red Reflex' },
  { key: 'oralCavity', label: 'Oral Cavity' },
  { key: 'heart', label: 'Heart' },
  { key: 'abdomen', label: 'Abdomen' },
  { key: 'lungs', label: 'Lungs' },
  { key: 'hernialOrifices', label: 'Hernial Orifices' },
] as const

// The growth chart sits beside the panels on wide screens and spans their rows.
const chartRows = computed(() => 6 + (showChildPanel.value ? 1 : 0) + (showPubertyPanel.value ? 1 : 0))
</script>

<template>
  <StateMessage v-if="showLoading" kind="loading" message="Loading Vitals" />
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
    <AppPanel title="Body Measurements" description="General physical measurements.">
      <div class="grid grid-cols-2 items-end gap-3 lg:grid-cols-4">
        <FormField v-slot="{ id }" label="Height (cm)">
          <NumericInput :id="id" v-model="form.height" unit="cm" step="0.1" :class="heightBelowP3 && FLAG_FIELD_CLASS" />
          <p v-if="heightBelowP3" class="text-xs font-semibold text-destructive touch:text-sm" role="status">Below 3rd percentile</p>
        </FormField>
        <FormField v-slot="{ id }" label="Weight (kg)">
          <NumericInput :id="id" v-model="form.weight" unit="kg" step="0.01" :class="weightBelowP3 && FLAG_FIELD_CLASS" />
          <p v-if="weightBelowP3" class="text-xs font-semibold text-destructive touch:text-sm" role="status">Below 3rd percentile</p>
        </FormField>
        <FormField v-slot="{ id }" label="Body Temperature (°C)">
          <NumericInput :id="id" v-model="form.temperature" unit="°C" step="0.1" :class="fever && FLAG_FIELD_CLASS" />
          <p v-if="fever" class="text-xs font-semibold text-destructive touch:text-sm" role="status">Fever (above {{ FEVER_THRESHOLD_C }} °C)</p>
        </FormField>
        <div class="flex flex-col gap-1">
          <span class="text-xs font-semibold touch:text-sm">BMI</span>
          <output class="flex h-8 items-center touch:h-11 touch:text-base border border-dashed border-border bg-muted px-2.5 text-xs tabular-nums" aria-live="polite">
            {{ bmi }}
          </output>
        </div>
      </div>
    </AppPanel>

    <AppPanel title="Cardiovascular" description="Blood pressure and heart rate readings.">
      <div class="grid grid-cols-2 items-end gap-3 md:grid-cols-3">
        <FormField v-slot="{ id }" label="Systolic Blood Pressure (mmHg)">
          <NumericInput :id="id" v-model="form.systolic" unit="mmHg" />
        </FormField>
        <FormField v-slot="{ id }" label="Diastolic Blood Pressure (mmHg)">
          <NumericInput :id="id" v-model="form.diastolic" unit="mmHg" />
        </FormField>
        <FormField v-slot="{ id }" label="Heart Rate (BPM)">
          <NumericInput :id="id" v-model="form.heartRate" unit="BPM" />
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

    <AppPanel title="Blood & Metabolic" description="Blood glucose, haemoglobin and diabetes status.">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormField v-slot="{ id }" label="Fasting Blood Glucose (mmol/L)">
          <NumericInput :id="id" v-model="form.bloodGlucoseFasting" unit="mmol/L" step="0.01" />
        </FormField>
        <FormField v-slot="{ id }" label="Non-Fasting Blood Glucose (mmol/L)">
          <NumericInput :id="id" v-model="form.bloodGlucoseNonFasting" unit="mmol/L" step="0.01" />
        </FormField>
        <FormField v-slot="{ id }" label="HbA1c Level (%)">
          <NumericInput :id="id" v-model="form.hba1c" unit="%" step="0.01" />
        </FormField>
        <FormField v-slot="{ id }" label="Hemocue Hemoglobin Count (g/dL)">
          <NumericInput :id="id" v-model="form.hemocueCount" unit="g/dL" step="0.01" />
        </FormField>
      </div>
      <div class="mt-3 flex flex-col gap-1">
        <span :id="diabetesLabelId" class="text-xs font-semibold touch:text-sm">History of Diabetes Mellitus?</span>
        <ChoiceGroup
          v-model="form.diabetesMellitus"
          :labelledby="diabetesLabelId"
          size="default"
          :options="[{ label: 'Yes', value: 'true' }, { label: 'No', value: 'false' }]"
        />
      </div>
    </AppPanel>

    <AppPanel
      v-if="showChildPanel"
      title="Child Health Assessment"
      description="Examination findings for children."
    >
      <div class="flex flex-col gap-1">
        <span :id="pallorLabelId" class="text-xs font-semibold touch:text-sm">Pallor present?</span>
        <ChoiceGroup
          v-model="form.child.pallor"
          :labelledby="pallorLabelId"
          size="default"
          :options="YES_NO"
        />
      </div>
      <div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormField v-slot="{ id }" label="Scoliosis" hint="e.g. None, or the curve seen">
          <Input :id="id" v-model="form.child.scoliosis" />
        </FormField>
        <FormField v-for="finding in CHILD_FINDINGS" :key="finding.key" v-slot="{ id }" :label="finding.label">
          <Input :id="id" v-model="form.child[finding.key]" />
        </FormField>
      </div>
    </AppPanel>

    <AppPanel
      v-if="showPubertyPanel"
      title="Puberty"
      description="Signs of puberty seen so far, and the age they started."
    >
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div v-for="item in pubertySigns" :key="item.sign" class="flex flex-col gap-1">
          <span :id="pubertyLabelIds[item.sign]" class="text-xs font-semibold touch:text-sm">{{ item.label }}</span>
          <ChoiceGroup
            v-model="form.puberty[item.sign]"
            :labelledby="pubertyLabelIds[item.sign]"
            size="default"
            :options="YES_NO"
          />
          <FormField
            v-if="form.puberty[item.sign] === 'true'"
            v-slot="{ id, describedby, invalid }"
            label="Age it started (years)"
            :error="pubertyFormErrors[`${item.sign}Age`]"
          >
            <NumericInput
              :id="id"
              v-model="form.puberty[`${item.sign}Age`]"
              unit="yrs"
              :aria-describedby="describedby"
              :aria-invalid="invalid || undefined"
            />
          </FormField>
        </div>
      </div>
      <FormField v-slot="{ id }" label="Additional notes" class="mt-3">
        <Textarea :id="id" v-model="form.puberty.additionalNotes" :rows="2" />
      </FormField>
    </AppPanel>

    <AppPanel title="Urinalysis" description="Urine test findings." collapsible :default-open="!!form.urineTest">
      <FormField v-slot="{ id }" label="Urinalysis Diagnostics (Leukocytes, Nitrites, Protein notes)">
        <Textarea :id="id" v-model="form.urineTest" :rows="3" />
      </FormField>
    </AppPanel>

    <AppPanel title="Additional Remarks" description="Any additional clinical notes." collapsible :default-open="!!form.others">
      <FormField v-slot="{ id }" label="Additional Clinical Remarks">
        <Textarea :id="id" v-model="form.others" :rows="3" />
      </FormField>
    </AppPanel>

    <!-- Growth chart: after the fields on narrow screens (so opening it never pushes a field away), pinned in a side column on wide screens. -->
    <div
      v-if="showChart"
      class="self-start min-[1128px]:sticky min-[1128px]:top-16 min-[1128px]:col-start-2 min-[1128px]:row-span-(--chart-rows) min-[1128px]:row-start-1"
      :style="{ '--chart-rows': chartRows }"
    >
      <AppPanel
        title="Growth Charts"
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
        {{ saving ? 'Saving…' : 'Save Records' }}
      </Button>
    </SaveBar>
    <UnsavedChangesDialog :guard="guard" what="the vitals form" />
  </form>
</template>
