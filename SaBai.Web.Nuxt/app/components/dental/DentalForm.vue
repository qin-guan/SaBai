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
 */
const props = defineProps<{ visitId: string, patientId?: string, patientName?: string }>()

const SECTIONS = [
  { id: 'dental-history', title: 'Dental history', tab: 'Dental history' },
  { id: 'chief-complaint', title: 'Chief complaint', tab: 'Complaint' },
  { id: 'clinical-examination', title: 'Clinical examination', tab: 'Clinical examination' },
  { id: 'dental-diagnosis', title: 'Dental diagnosis', tab: 'Diagnosis' },
  { id: 'treatment-provided', title: 'Treatment provided', tab: 'Treatment provided' },
  { id: 'referral', title: 'Referral', tab: 'Referral' },
  { id: 'remarks', title: 'Remarks', tab: 'Remarks' },
  { id: 'mouth-photo', title: 'Mouth photo', tab: 'Mouth photo' },
  { id: 'attachments', title: 'Attachments', tab: 'Attachments' },
] as const

const { data, isLoading } = useVisitDental(() => props.visitId)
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

const ids = Object.fromEntries(
  [...HISTORY_YES_NO_UNKNOWN, ...HISTORY_YES_NO].map(q => [q.name, useId()]),
) as Record<string, string>
const extraIds = { brushingFrequency: useId(), sugarConsumption: useId() }
</script>

<template>
  <StateMessage v-if="isLoading" kind="loading" message="Loading dental consult…" />
  <form v-else ref="formEl" novalidate aria-label="Dental consult" @submit.prevent="submit"
    @keydown.enter="enterMovesToNextField">
    <!-- Section jump bar: sticks under the app bar; scrolls sideways on phones. -->
    <nav
      aria-label="Dental consult sections"
      class="sticky z-20 mb-3 flex gap-px overflow-x-auto border border-border bg-band"
      :style="{ top: 'var(--app-header-h)' }"
    >
      <a
        v-for="(section, index) in SECTIONS"
        :key="section.id"
        :href="`#${section.id}`"
        class="flex shrink-0 items-center gap-1.5 px-3 py-2 text-xs font-semibold whitespace-nowrap text-chrome hover:bg-accent focus-visible:bg-accent touch:py-3 touch:text-sm"
      >
        <span class="text-muted-foreground" aria-hidden="true">{{ index + 1 }}</span>
        {{ section.tab }}
      </a>
    </nav>

    <DraftNotice :restored-at="draft.restoredAt.value" @discard="form = draft.discard()" />
    <div class="flex flex-col gap-3">
      <AppPanel :id="SECTIONS[0].id" :step="1" :title="SECTIONS[0].title">
        <div class="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          <div v-for="q in HISTORY_YES_NO_UNKNOWN.slice(0, 2)" :key="q.name" class="flex flex-col gap-1">
            <span :id="ids[q.name]" class="text-xs font-semibold touch:text-sm">{{ q.label }}</span>
            <ChoiceGroup v-model="form[q.name]" :labelledby="ids[q.name]" :options="YES_NO_UNKNOWN" />
          </div>
          <div v-for="q in HISTORY_YES_NO" :key="q.name" class="flex flex-col gap-1">
            <span :id="ids[q.name]" class="text-xs font-semibold touch:text-sm">{{ q.label }}</span>
            <ChoiceGroup v-model="form[q.name]" :labelledby="ids[q.name]" :options="YES_NO" />
          </div>
          <div class="flex flex-col gap-1">
            <span :id="extraIds.brushingFrequency" class="text-xs font-semibold touch:text-sm">{{ BRUSHING_FREQUENCY_LABEL }}</span>
            <ChoiceGroup v-model="form.brushingFrequency" :labelledby="extraIds.brushingFrequency" :options="BRUSHING_FREQUENCY" />
          </div>
          <div class="flex flex-col gap-1">
            <span :id="ids.fluorideToothpaste" class="text-xs font-semibold touch:text-sm">Fluoride toothpaste</span>
            <ChoiceGroup v-model="form.fluorideToothpaste" :labelledby="ids.fluorideToothpaste" :options="YES_NO_UNKNOWN" />
          </div>
          <div class="flex flex-col gap-1">
            <span :id="extraIds.sugarConsumption" class="text-xs font-semibold touch:text-sm">Sugar consumption</span>
            <ChoiceGroup v-model="form.sugarConsumption" :labelledby="extraIds.sugarConsumption" :options="SUGAR_CONSUMPTION" />
          </div>
        </div>
        <div class="mt-3">
          <FormField v-slot="{ id }" label="Other dental history (optional)">
            <Input :id="id" v-model="form.otherDentalHistory" placeholder="e.g. Braces, previous filling" />
          </FormField>
        </div>
      </AppPanel>

      <AppPanel :id="SECTIONS[1].id" :step="2" :title="SECTIONS[1].title">
        <FormField v-slot="{ id }" label="Chief complaint" hide-label>
          <Input :id="id" v-model="form.chiefComplaint" placeholder="e.g. Toothache, lower left, 3 days" />
        </FormField>
      </AppPanel>

      <AppPanel :id="SECTIONS[2].id" :step="3" :title="SECTIONS[2].title">
        <h3 class="mb-2 text-xs font-semibold text-muted-foreground touch:text-sm">
          A. Extraoral examination
        </h3>
        <div class="grid grid-cols-2 items-end gap-3 lg:grid-cols-4">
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
        <h3 class="mt-4 mb-2 text-xs font-semibold text-muted-foreground touch:text-sm">
          B. Intraoral examination
        </h3>
        <div class="grid grid-cols-2 items-end gap-3 lg:grid-cols-3">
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
      </AppPanel>

      <AppPanel :id="SECTIONS[3].id" :step="4" :title="SECTIONS[3].title">
        <div class="flex flex-col gap-2">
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
          <Button variant="add" class="w-full" @click="addDiagnosis">
            <PhPlus aria-hidden="true" /> Add diagnosis
          </Button>
        </div>
      </AppPanel>

      <AppPanel :id="SECTIONS[4].id" :step="5" :title="SECTIONS[4].title" flush>
        <div class="hidden grid-cols-[6rem_11rem_1fr_1fr_1fr] gap-2 border-b border-border bg-stripe px-3 py-1 text-xs touch:text-xs font-semibold text-muted-foreground md:grid" aria-hidden="true">
          <span>Treatment</span><span>Status</span><span>Date</span><span>Operator</span><span>Tooth no.</span>
        </div>
        <div
          v-for="{ key, label } in TREATMENTS"
          :key="key"
          role="group"
          :aria-label="label"
          class="grid grid-cols-2 items-center gap-2 border-b border-border px-3 py-2 last:border-b-0 md:grid-cols-[6rem_11rem_1fr_1fr_1fr]"
        >
          <!-- Phones: name and status, then date and operator side by side, then tooth no. -->
          <span class="col-span-2 text-sm font-bold md:col-span-1">{{ label }}</span>
          <ChoiceGroup v-model="form[`${key}Done`]" class="col-span-2 md:col-span-1" :label="`${label} status`" :options="TREATMENT_STATUS" />
          <Input v-model="form[`${key}Date`]" type="date" :aria-label="`${label} date`" />
          <Input v-model="form[`${key}Operator`]" :placeholder="`${label} operator`" :aria-label="`${label} operator`" />
          <Input v-model="form[`${key}ToothNumbers`]" class="col-span-2 md:col-span-1" :placeholder="`${label} tooth no.`" :aria-label="`${label} tooth no.`" />
        </div>
      </AppPanel>

      <AppPanel :id="SECTIONS[5].id" :step="6" :title="SECTIONS[5].title">
        <DentalReferrals
          :visit-id="props.visitId"
          :dental-consult-id="data?.id"
          :patient-id="props.patientId"
          :patient-name="props.patientName"
        />
      </AppPanel>

      <AppPanel :id="SECTIONS[6].id" :step="7" :title="SECTIONS[6].title">
        <FormField v-slot="{ id }" label="Remarks" hide-label>
          <Textarea :id="id" v-model="form.remarks" :rows="3" />
        </FormField>
      </AppPanel>

      <AppPanel :id="SECTIONS[7].id" :step="8" :title="SECTIONS[7].title">
        <MouthPhotoSection v-model="form.imageFileId" :patient-id="props.patientId" :saved-file-id="data?.imageFileId" />
      </AppPanel>

      <AppPanel :id="SECTIONS[8].id" :step="9" :title="SECTIONS[8].title" description="X-rays, photos and reports for this consult.">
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
