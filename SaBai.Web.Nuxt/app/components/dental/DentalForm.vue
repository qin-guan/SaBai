<script setup lang="ts">
import { PhArrowCounterClockwise, PhFloppyDisk, PhPlus, PhTrash } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { saveDental } from '~/offline/mutations/visitRecords'

/**
 * The dental station's consultation for one visit. Loads any saved
 * consultation and saves the whole form back with a single PUT.
 *
 * The numbered panels are the consult in the order it is done (complaint and
 * history, examination, diagnosis, treatment, referral). Remarks, the mouth
 * photo and attachments are optional extras: unnumbered and collapsed, but
 * open whenever they already hold something, so nothing saved is hidden.
 */
const props = defineProps<{ visitId: string, patientId?: string, patientName?: string }>()

const SECTIONS = [
  { id: 'dental-history', title: 'Complaint & dental history', tab: 'Complaint & history', step: 1 },
  { id: 'clinical-examination', title: 'Clinical examination', tab: 'Clinical examination', step: 2 },
  { id: 'dental-diagnosis', title: 'Dental diagnosis', tab: 'Diagnosis', step: 3 },
  { id: 'treatment-provided', title: 'Treatment provided', tab: 'Treatment provided', step: 4 },
  { id: 'referral', title: 'Referral', tab: 'Referral', step: 5 },
  { id: 'remarks', title: 'Remarks', tab: 'Remarks' },
  { id: 'mouth-photo', title: 'Mouth photo', tab: 'Mouth photo' },
  { id: 'attachments', title: 'Attachments', tab: 'Attachments' },
] as const

const { data, isLoading } = useVisitDental(() => props.visitId)
const loaded = ref(false)
// Only the first load shows the loading message: a live refresh of a visit with no record yet must not remount the form.
const showLoading = computed(() => !loaded.value && isLoading.value)
// The same cached list DentalAttachments shows: its panel opens when there are files.
const { data: attachments } = useDentalAttachments(() => props.visitId)
const form = ref<DentalFormValues>(toDentalFormValues(null))
const draft = useFormDraft(() => `dental:${props.visitId}`, form)
const baseline = ref('')
const isDirty = computed(() => JSON.stringify(form.value) !== baseline.value)
const formEl = ref<HTMLFormElement>()
// Times this form for the station wait estimate.
const serviceTimer = useServiceTimer('dental', formEl, () => form.value)

function load(values: DentalFormValues) {
  form.value = values
  baseline.value = JSON.stringify(values)
}

watch([data, isLoading], () => {
  if (isLoading.value)
    return
  // The record changing on another device reloads the form: what was just typed here is kept as the draft first.
  draft.flush()
  const values = toDentalFormValues(data.value)
  load(values)
  const stored = draft.resume(values)
  const resumed = normalizeDentalDraft(stored)
  // A draft saved before the mouth photo existed has no id: keep the saved photo.
  form.value = { ...resumed, imageFileId: stored.imageFileId ?? values.imageFileId }
  // A draft that only differed in the removed referral fields is no draft at all.
  if (JSON.stringify(form.value) === JSON.stringify(values))
    draft.clear(values)
  loaded.value = true
}, { immediate: true })

function addDiagnosis() {
  form.value.diagnoses.push({ value: '' })
  nextTick(() => {
    const inputs = formEl.value?.querySelectorAll<HTMLInputElement>('[data-dental-diagnosis]')
    inputs?.[inputs.length - 1]?.focus()
  })
}

const saveMutation = useOfflineMutation(saveDental)
const saving = saveMutation.isPending

async function submit() {
  if (saving.value || isLoading.value)
    return

  const values = { ...form.value }
  try {
    const outcome = await saveMutation.mutateAsync({
      id: data.value?.id ?? uuidv7(),
      visitId: props.visitId,
      patientId: props.patientId,
      patientName: props.patientName,
      recordedAt: new Date().toISOString(),
      fields: toDentalRequest(values),
    })
    serviceTimer.saved()
    load(values)
    draft.clear(values)
    notifySaved(outcome, 'Dental consult saved.', 'dental.save')
  }
  catch (error) {
    toast.error(getApiErrorMessage(error, "Couldn't save the dental consult."))
  }
}

useSaveShortcut(submit)
const guard = useUnsavedChangesGuard(isDirty, { save: submit, discard: () => { form.value = draft.discard() } })

</script>

<template>
  <StateMessage v-if="showLoading" kind="loading" message="Loading dental consult…" />
  <form v-else ref="formEl" novalidate aria-label="Dental consult" @submit.prevent="submit"
    @keydown.enter="enterMovesToNextField">
    <!-- Section jump bar: sticks under the app bar and the pinned patient strip; scrolls sideways on phones. Only the steps of the consult are numbered. -->
    <nav
      aria-label="Dental consult sections"
      class="sticky z-20 mb-4 flex gap-px overflow-x-auto border border-border bg-band"
      :style="{ top: 'calc(var(--app-header-h) + var(--patient-strip-h, 0px))' }"
    >
      <a
        v-for="section in SECTIONS"
        :key="section.id"
        :href="`#${section.id}`"
        class="flex shrink-0 items-center gap-1.5 px-3 py-2 text-xs font-semibold whitespace-nowrap text-chrome hover:bg-accent focus-visible:bg-accent touch:py-3 touch:text-sm"
      >
        <span v-if="'step' in section" class="text-muted-foreground" aria-hidden="true">{{ section.step }}</span>
        {{ section.tab }}
      </a>
    </nav>

    <DraftNotice :restored-at="draft.restoredAt.value" @discard="form = draft.discard()" />
    <div class="flex flex-col gap-4">
      <AppPanel :id="SECTIONS[0].id" :step="SECTIONS[0].step" :title="SECTIONS[0].title">
        <div class="flex flex-col gap-5">
          <!-- Why the patient came: first, since the history and examination follow from it. -->
          <FormField v-slot="{ id }" label="Chief complaint">
            <Input :id="id" v-model="form.chiefComplaint" placeholder="e.g. Toothache, lower left, 3 days" />
          </FormField>
          <FormSection title="Dental history">
            <div class="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
              <ChoiceField v-for="q in HISTORY_YES_NO_UNKNOWN.slice(0, 2)" :key="q.name" v-slot="{ labelledby }" :label="q.label">
                <ChoiceGroup v-model="form[q.name]" :labelledby="labelledby" :options="YES_NO_UNKNOWN" />
              </ChoiceField>
              <ChoiceField v-for="q in HISTORY_YES_NO" :key="q.name" v-slot="{ labelledby }" :label="q.label">
                <ChoiceGroup v-model="form[q.name]" :labelledby="labelledby" :options="YES_NO" />
              </ChoiceField>
              <ChoiceField v-slot="{ labelledby }" :label="BRUSHING_FREQUENCY_LABEL">
                <ChoiceGroup v-model="form.brushingFrequency" :labelledby="labelledby" :options="BRUSHING_FREQUENCY" />
              </ChoiceField>
              <ChoiceField v-slot="{ labelledby }" label="Fluoride toothpaste">
                <ChoiceGroup v-model="form.fluorideToothpaste" :labelledby="labelledby" :options="YES_NO_UNKNOWN" />
              </ChoiceField>
              <ChoiceField v-slot="{ labelledby }" label="Sugar consumption">
                <ChoiceGroup v-model="form.sugarConsumption" :labelledby="labelledby" :options="SUGAR_CONSUMPTION" />
              </ChoiceField>
            </div>
            <FormField v-slot="{ id }" label="Other dental history (optional)">
              <Input :id="id" v-model="form.otherDentalHistory" placeholder="e.g. Braces, previous filling" />
            </FormField>
          </FormSection>
        </div>
      </AppPanel>

      <AppPanel :id="SECTIONS[1].id" :step="SECTIONS[1].step" :title="SECTIONS[1].title">
        <div class="flex flex-col gap-5">
          <FormSection title="A. Extraoral examination">
            <div class="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
              <FormField v-for="q in EXTRAORAL_EXAM" :key="q.name" v-slot="{ id }" :label="q.label">
                <NativeSelect :id="id" v-model="form[q.name]">
                  <NativeSelectOption value="">
                    Select...
                  </NativeSelectOption>
                  <NativeSelectOption v-for="o in q.options" :key="o.value" :value="o.value">
                    {{ o.label }}
                  </NativeSelectOption>
                </NativeSelect>
              </FormField>
            </div>
          </FormSection>
          <FormSection title="B. Intraoral examination">
            <div class="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
              <FormField v-for="q in INTRAORAL_EXAM" :key="q.name" v-slot="{ id }" :label="q.label">
                <NativeSelect :id="id" v-model="form[q.name]">
                  <NativeSelectOption value="">
                    Select...
                  </NativeSelectOption>
                  <NativeSelectOption v-for="o in q.options" :key="o.value" :value="o.value">
                    {{ o.label }}
                  </NativeSelectOption>
                </NativeSelect>
              </FormField>
            </div>
          </FormSection>
        </div>
      </AppPanel>

      <AppPanel :id="SECTIONS[2].id" :step="SECTIONS[2].step" :title="SECTIONS[2].title">
        <div class="flex flex-col gap-3">
          <div v-for="(diagnosis, index) in form.diagnoses" :key="index" class="flex gap-2">
            <Input
              v-model="diagnosis.value"
              data-dental-diagnosis
              :aria-label="`Diagnosis ${index + 1}`"
              @keydown.enter.prevent.stop="index === form.diagnoses.length - 1 && diagnosis.value.trim() ? addDiagnosis() : enterMovesToNextField($event)"
              placeholder="e.g. Dental caries"
            />
            <Button variant="outline" :aria-label="`Remove diagnosis ${index + 1}`" @click="form.diagnoses.splice(index, 1)">
              <PhTrash aria-hidden="true" /> <span class="hidden sm:inline">Remove</span>
            </Button>
          </div>
          <!-- Full width on phones (easy to hit); its own width above, so it does not read as a section band. -->
          <Button variant="add" class="w-full sm:w-auto sm:self-start" @click="addDiagnosis">
            <PhPlus aria-hidden="true" /> Add diagnosis
          </Button>
        </div>
      </AppPanel>

      <AppPanel :id="SECTIONS[3].id" :step="SECTIONS[3].step" :title="SECTIONS[3].title" flush>
        <div class="hidden grid-cols-[6rem_11rem_1fr_1fr_1fr] gap-2 border-b border-border bg-stripe px-3 py-1 text-xs font-semibold text-muted-foreground touch:text-sm md:grid" aria-hidden="true">
          <span>Treatment</span><span>Status</span><span>Date</span><span>Operator</span><span>Tooth no.</span>
        </div>
        <div
          v-for="{ key, label } in TREATMENTS"
          :key="key"
          role="group"
          :aria-label="label"
          class="grid grid-cols-1 items-center gap-2 border-b border-border px-3 py-2 last:border-b-0 md:grid-cols-[6rem_11rem_1fr_1fr_1fr]"
        >
          <span class="text-sm font-bold">{{ label }}</span>
          <ChoiceGroup v-model="form[`${key}Done`]" :label="`${label} status`" :options="TREATMENT_STATUS" />
          <Input v-model="form[`${key}Date`]" type="date" :aria-label="`${label} date`" />
          <Input v-model="form[`${key}Operator`]" :placeholder="`${label} operator`" :aria-label="`${label} operator`" />
          <Input v-model="form[`${key}ToothNumbers`]" :placeholder="`${label} tooth no.`" :aria-label="`${label} tooth no.`" />
        </div>
      </AppPanel>

      <AppPanel :id="SECTIONS[4].id" :step="SECTIONS[4].step" :title="SECTIONS[4].title">
        <DentalReferrals
          :visit-id="props.visitId"
          :dental-consult-id="data?.id"
          :patient-id="props.patientId"
          :patient-name="props.patientName"
        />
      </AppPanel>

      <!-- Optional extras: collapsed until used, open when they hold something (typed, saved or attached). -->
      <AppPanel :id="SECTIONS[5].id" :title="SECTIONS[5].title" collapsible :default-open="!!form.remarks">
        <FormField v-slot="{ id }" label="Remarks" hide-label>
          <Textarea :id="id" v-model="form.remarks" :rows="3" />
        </FormField>
      </AppPanel>

      <AppPanel :id="SECTIONS[6].id" :title="SECTIONS[6].title" tone="reference" collapsible :default-open="!!form.imageFileId">
        <MouthPhotoSection v-model="form.imageFileId" :patient-id="props.patientId" :saved-file-id="data?.imageFileId" />
      </AppPanel>

      <AppPanel
        :id="SECTIONS[7].id"
        :title="SECTIONS[7].title"
        tone="reference"
        description="X-rays, photos and reports for this consult."
        collapsible
        :default-open="!!attachments?.length"
      >
        <DentalAttachments :visit-id="props.visitId" :patient-id="props.patientId" :saved="!!data?.id" />
      </AppPanel>
    </div>

    <SaveBar>
      <span v-if="isDirty" class="text-xs font-semibold text-warning touch:text-sm">Unsaved changes</span>
      <Button variant="outline" :disabled="!isDirty" @click="form = draft.discard()">
        <PhArrowCounterClockwise aria-hidden="true" /> Reset<span class="hidden sm:inline">&nbsp;form</span>
      </Button>
      <Button type="submit" variant="success" :disabled="saving">
        <PhFloppyDisk aria-hidden="true" />
        <template v-if="saving">Saving…</template>
        <template v-else>
          Save<span class="hidden sm:inline">&nbsp;dental consult</span>
        </template>
      </Button>
    </SaveBar>
    <UnsavedChangesDialog :guard="guard" what="the dental consult" />
  </form>
</template>
