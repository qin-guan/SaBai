<script setup lang="ts">
import { PhEye, PhFloppyDisk } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import type { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { createEyesight, updateEyesight, type EyesightFields } from '~/offline/mutations/visitRecords'

/**
 * Full eyesight record for a visit (acuity, pinhole, astigmatism, prescribed
 * glasses, comments). Acuity/pinhole fields validate after first blur and then
 * live, so errors show before Save and clear once the input is valid. The
 * optional guided test (`SnellenGuide`) fills the acuity and pinhole fields, or (after glasses) only the after-glasses fields.
 */
const props = defineProps<{ visitId: string, patientId?: string, patientName?: string }>()

type Key = keyof EyesightFormValues

const VALIDATORS: Partial<Record<Key, z.ZodType>> = {
  leftEyeDegreeAfterGlasses: visualAcuitySchema,
  rightEyeDegreeAfterGlasses: visualAcuitySchema,
  leftEyeDegree: visualAcuitySchema,
  rightEyeDegree: visualAcuitySchema,
  leftEyePinhole: pinholeSchema,
  rightEyePinhole: pinholeSchema,
}

const SECTIONS: { title: string, fields: { name: Key, label: string, side: 'Right' | 'Left' }[] }[] = [
  {
    title: 'Visual Acuity',
    fields: [
      { name: 'rightEyeDegree', label: 'Right Eye Visual Acuity', side: 'Right' },
      { name: 'leftEyeDegree', label: 'Left Eye Visual Acuity', side: 'Left' },
    ],
  },
  {
    title: 'Pinhole',
    fields: [
      { name: 'rightEyePinhole', label: 'Right Eye Pinhole', side: 'Right' },
      { name: 'leftEyePinhole', label: 'Left Eye Pinhole', side: 'Left' },
    ],
  },
  {
    title: 'Visual acuity after glasses',
    fields: [
      { name: 'rightEyeDegreeAfterGlasses', label: 'Right Eye After Glasses', side: 'Right' },
      { name: 'leftEyeDegreeAfterGlasses', label: 'Left Eye After Glasses', side: 'Left' },
    ],
  },
  {
    title: 'Astigmatism',
    fields: [
      { name: 'rightAstigmatism', label: 'Right Astigmatism', side: 'Right' },
      { name: 'leftAstigmatism', label: 'Left Astigmatism', side: 'Left' },
    ],
  },
  {
    title: 'Prescribed Glasses (Degree)',
    fields: [
      { name: 'rightPrescribedGlassesDegree', label: 'Right Prescribed Glasses Degree', side: 'Right' },
      { name: 'leftPrescribedGlassesDegree', label: 'Left Prescribed Glasses Degree', side: 'Left' },
    ],
  },
]

const { data: eyesight, isLoading } = useVisitEyesight(() => props.visitId)
const form = ref<EyesightFormValues>({ ...BLANK_EYESIGHT })
const draft = useFormDraft(() => `eyesight:${props.visitId}`, form)
const baseline = ref('')
const touched = ref(new Set<Key>())
const isDirty = computed(() => JSON.stringify(form.value) !== baseline.value)
const formEl = ref<HTMLFormElement>()
// Times this form for the station wait estimate.
const serviceTimer = useServiceTimer('vision', formEl, () => form.value)

function load(values: EyesightFormValues) {
  form.value = { ...values }
  baseline.value = JSON.stringify(form.value)
  touched.value = new Set()
}

watch([eyesight, isLoading], () => {
  if (isLoading.value)
    return
  const data = (eyesight.value ?? {}) as Partial<Record<Key, string | null>>
  const values = { ...BLANK_EYESIGHT }
  for (const key of Object.keys(values) as Key[])
    values[key] = data[key] ?? ''
  load(values)
  form.value = { ...draft.resume(values) }
}, { immediate: true })

const errors = computed(() => {
  const result: Partial<Record<Key, string>> = {}
  for (const [key, schema] of Object.entries(VALIDATORS) as [Key, z.ZodType][]) {
    if (!touched.value.has(key))
      continue
    const message = schemaError(schema, form.value[key])
    if (message)
      result[key] = message
  }
  return result
})

const createEyesightMutation = useOfflineMutation(createEyesight)
const updateEyesightMutation = useOfflineMutation(updateEyesight)
const saving = computed(() => createEyesightMutation.isPending.value || updateEyesightMutation.isPending.value)

async function submit() {
  if (saving.value || isLoading.value)
    return
  touched.value = new Set(Object.keys(VALIDATORS) as Key[])
  if (Object.keys(errors.value).length) {
    focusFirstInvalid(formEl.value)
    return
  }
  if (!isDirty.value) {
    toast.error('No form field changed!')
    return
  }

  const data = { ...form.value }
  const fields: EyesightFields = {
    leftEyeDegree: data.leftEyeDegree || undefined,
    rightEyeDegree: data.rightEyeDegree || undefined,
    // After-glasses: omitted = unchanged, '' = clears a saved reading.
    leftEyeDegreeAfterGlasses: data.leftEyeDegreeAfterGlasses?.trim() ?? undefined,
    rightEyeDegreeAfterGlasses: data.rightEyeDegreeAfterGlasses?.trim() ?? undefined,
    // An empty pinhole reading is sent as '' so it clears an older result.
    leftEyePinhole: data.leftEyePinhole ?? undefined,
    rightEyePinhole: data.rightEyePinhole ?? undefined,
    leftAstigmatism: data.leftAstigmatism || undefined,
    rightAstigmatism: data.rightAstigmatism || undefined,
    leftPrescribedGlassesDegree: data.leftPrescribedGlassesDegree || undefined,
    rightPrescribedGlassesDegree: data.rightPrescribedGlassesDegree || undefined,
    comments: data.comments || undefined,
  }
  const existingId = eyesight.value?.id
  const vars = {
    id: existingId ?? uuidv7(),
    visitId: props.visitId,
    patientId: props.patientId,
    patientName: props.patientName,
    recordedAt: new Date().toISOString(),
    fields,
  }
  try {
    const outcome = existingId
      ? await updateEyesightMutation.mutateAsync(vars)
      : await createEyesightMutation.mutateAsync(vars)
    serviceTimer.saved()
    load(data)
    draft.clear(data)
    notifySaved(outcome, 'Vision record saved successfully!')
  }
  catch (error) {
    toast.error(getApiErrorMessage(error, 'Failed to save vision record.'))
  }
}

useSaveShortcut(submit)
const guard = useUnsavedChangesGuard(isDirty, { save: submit, discard: () => { form.value = { ...draft.discard() } } })

/** Which guided test is open (null while closed), and what its target fields held when it opened. */
const guide = ref<{ afterGlasses: boolean, current: GuideResults } | null>(null)

function openGuide(afterGlasses = false) {
  const v = form.value
  guide.value = {
    afterGlasses,
    current: afterGlasses
      ? {
          rightEyeDegree: v.rightEyeDegreeAfterGlasses ?? '',
          leftEyeDegree: v.leftEyeDegreeAfterGlasses ?? '',
          rightEyePinhole: '',
          leftEyePinhole: '',
        }
      : {
          rightEyeDegree: v.rightEyeDegree ?? '',
          leftEyeDegree: v.leftEyeDegree ?? '',
          rightEyePinhole: v.rightEyePinhole ?? '',
          leftEyePinhole: v.leftEyePinhole ?? '',
        },
  }
}

function applyGuide(values: Partial<GuideResults>) {
  if (guide.value?.afterGlasses) {
    // After-glasses results go only into the after-glasses fields.
    if (values.rightEyeDegree !== undefined) {
      form.value.rightEyeDegreeAfterGlasses = values.rightEyeDegree
      touched.value.add('rightEyeDegreeAfterGlasses')
    }
    if (values.leftEyeDegree !== undefined) {
      form.value.leftEyeDegreeAfterGlasses = values.leftEyeDegree
      touched.value.add('leftEyeDegreeAfterGlasses')
    }
    guide.value = null
    return
  }
  for (const [key, value] of Object.entries(values) as [keyof GuideResults, string][]) {
    form.value[key] = value
    touched.value.add(key)
  }
  guide.value = null
}
</script>

<template>
  <StateMessage v-if="isLoading" kind="loading" message="Loading vision data" />
  <form v-else ref="formEl" novalidate aria-label="Vision record" @submit.prevent="submit"
    @keydown.enter="enterMovesToNextField">
    <DraftNotice :restored-at="draft.restoredAt.value" @discard="form = draft.discard()" />
    <AppPanel title="Eyesight" description="Right eye first, then left (VA notation e.g. 6/9, 6/9-2, CF, HM, LP, NLP).">
      <template #actions>
        <Button variant="outline" size="sm" @click="openGuide()">
          <PhEye aria-hidden="true" /> Guided test
        </Button>
      </template>
      <div class="flex flex-col divide-y divide-border">
        <div
          v-for="section in SECTIONS"
          :key="section.title"
          class="grid grid-cols-1 gap-3 py-3 first:pt-0 md:grid-cols-[12rem_1fr_1fr] md:items-start"
        >
          <div class="flex flex-col items-start gap-1.5 md:pt-6">
            <h3 class="text-[0.8125rem] font-bold text-chrome touch:text-sm">
              {{ section.title }}
            </h3>
            <Button
              v-if="section.title === 'Visual acuity after glasses'"
              variant="outline"
              size="sm"
              @click="openGuide(true)"
            >
              <PhEye aria-hidden="true" /> Guided test after glasses
            </Button>
          </div>
          <FormField
            v-for="field in section.fields"
            :key="field.name"
            v-slot="{ id, describedby, invalid }"
            :label="field.label"
            :error="errors[field.name]"
          >
            <Input
              :id="id"
              v-model="form[field.name]"
              autocapitalize="characters"
              autocomplete="off"
              spellcheck="false"
              :aria-describedby="describedby"
              :aria-invalid="invalid || undefined"
              class="font-mono uppercase"
              @blur="touched.add(field.name)"
            />
          </FormField>
        </div>
        <div class="pt-3">
          <FormField v-slot="{ id }" label="Comments">
            <Textarea :id="id" v-model="form.comments" :rows="3" />
          </FormField>
        </div>
      </div>
    </AppPanel>
    <SaveBar>
      <span v-if="isDirty" class="text-xs font-semibold text-warning touch:text-sm">Unsaved changes</span>
      <Button type="submit" variant="success" :disabled="saving">
        <PhFloppyDisk aria-hidden="true" />
        {{ saving ? 'Saving…' : 'Save Records' }}
      </Button>
    </SaveBar>
    <SnellenGuide
      v-if="guide"
      :current="guide.current"
      :after-glasses="guide.afterGlasses"
      @apply="applyGuide"
      @close="guide = null"
    />
    <UnsavedChangesDialog :guard="guard" what="the vision record" />
  </form>
</template>
