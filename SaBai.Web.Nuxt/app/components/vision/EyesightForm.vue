<script setup lang="ts">
import { PhEye, PhFloppyDisk } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import type { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { FLAGGED_INPUT_CLASSES } from '~/components/app/FlagNote.vue'
import { createEyesight, updateEyesight, type EyesightFields } from '~/offline/mutations/visitRecords'

/**
 * Full eyesight record for a visit (acuity, pinhole, astigmatism, prescribed
 * glasses, comments). Acuity/pinhole fields validate after first blur and then
 * live, so errors show before Save and clear once the input is valid. The
 * optional guided test (`SnellenGuide`) fills the acuity and pinhole fields, or (after glasses) only the after-glasses fields.
 * Each pair of readings is a titled section (right eye, then left). Readings
 * with a low-vision finding (NLP, HM, a failed check) are flagged as they are
 * entered, the same way the consult page flags them.
 */
const props = defineProps<{ visitId: string, patientId?: string, patientName?: string }>()

type Key = keyof EyesightFormValues
type TextKey = Exclude<Key, 'lowVisionResults'>

const VALIDATORS: Partial<Record<TextKey, z.ZodType>> = {
  leftEyeDegreeAfterGlasses: visualAcuitySchema,
  rightEyeDegreeAfterGlasses: visualAcuitySchema,
  leftEyeDegree: visualAcuitySchema,
  rightEyeDegree: visualAcuitySchema,
  leftEyePinhole: pinholeSchema,
  rightEyePinhole: pinholeSchema,
}

const SECTIONS: { title: string, fields: { name: TextKey, label: string, side: 'Right' | 'Left' }[] }[] = [
  {
    title: 'Visual acuity',
    fields: [
      { name: 'rightEyeDegree', label: 'Right eye visual acuity', side: 'Right' },
      { name: 'leftEyeDegree', label: 'Left eye visual acuity', side: 'Left' },
    ],
  },
  {
    title: 'Pinhole',
    fields: [
      { name: 'rightEyePinhole', label: 'Right eye pinhole', side: 'Right' },
      { name: 'leftEyePinhole', label: 'Left eye pinhole', side: 'Left' },
    ],
  },
  {
    title: 'Visual acuity after glasses',
    fields: [
      { name: 'rightEyeDegreeAfterGlasses', label: 'Right eye after glasses', side: 'Right' },
      { name: 'leftEyeDegreeAfterGlasses', label: 'Left eye after glasses', side: 'Left' },
    ],
  },
  {
    title: 'Astigmatism',
    fields: [
      { name: 'rightAstigmatism', label: 'Right astigmatism', side: 'Right' },
      { name: 'leftAstigmatism', label: 'Left astigmatism', side: 'Left' },
    ],
  },
  {
    title: 'Prescribed glasses (degree)',
    fields: [
      { name: 'rightPrescribedGlassesDegree', label: 'Right prescribed glasses degree', side: 'Right' },
      { name: 'leftPrescribedGlassesDegree', label: 'Left prescribed glasses degree', side: 'Left' },
    ],
  },
]

const { data: eyesight, isLoading } = useVisitEyesight(() => props.visitId)
const loaded = ref(false)
// Only the first load shows the loading message. A visit with no record yet has no data, so a live refresh
// puts its query back to loading: swapping the form out then would remount it and restart an open guided test.
const showLoading = computed(() => !loaded.value && isLoading.value)
const form = ref<EyesightFormValues>({ ...BLANK_EYESIGHT })
const draft = useFormDraft(() => `eyesight:${props.visitId}`, form)
const baseline = ref('')
const touched = ref(new Set<TextKey>())
const isDirty = computed(() => JSON.stringify(form.value) !== baseline.value)
const formEl = ref<HTMLFormElement>()
// Times this form for the station wait estimate.
const serviceTimer = useServiceTimer('vision', formEl, () => form.value)

/** A form value set with every field present and the answers in their canonical shape (old drafts and records lack them). */
function complete(values: Partial<EyesightFormValues>): EyesightFormValues {
  return { ...BLANK_EYESIGHT, ...values, lowVisionResults: normalizeLowVisionResults(values.lowVisionResults) }
}

function load(values: EyesightFormValues) {
  form.value = { ...values }
  baseline.value = JSON.stringify(form.value)
  touched.value = new Set()
}

watch([eyesight, isLoading], () => {
  if (isLoading.value)
    return
  // The record changing on another device reloads the form: what was just typed here is kept as the draft first.
  draft.flush()
  const data = (eyesight.value ?? {}) as Partial<Record<TextKey, string | null>> & { lowVisionResults?: unknown }
  const values = complete({})
  for (const key of Object.keys(values) as Key[]) {
    if (key !== 'lowVisionResults')
      values[key] = data[key] ?? ''
  }
  values.lowVisionResults = normalizeLowVisionResults(data.lowVisionResults)
  load(values)
  form.value = complete(draft.resume(values))
  loaded.value = true
}, { immediate: true })

/** Set once a save was tried, so incomplete low-vision checks are only flagged then. */
const triedSave = ref(false)

/**
 * A 6/60 or 6/120 reading needs all three checks answered. Only a reading or answers
 * changed since the saved record are held to it, so an older record still saves.
 */
function incompleteChecks(field: AcuityField): boolean {
  const reading = form.value[field]
  if (!needsLowVisionChecks(reading))
    return false
  const answers = form.value.lowVisionResults[field]
  const saved = normalizeLowVisionResults(eyesight.value?.lowVisionResults)[field]
  const complete = !!answers && LOW_VISION_CHECKS.every(({ key }) => typeof answers[key] === 'boolean')
  const changed = reading !== (eyesight.value?.[field] ?? '')
    || LOW_VISION_CHECKS.some(({ key }) => answers?.[key] !== saved?.[key])
  return changed && !complete
}
const CHECKS_MESSAGE = 'Answer counting fingers, hand movement and light perception for this reading.'

const errors = computed(() => {
  const result: Partial<Record<TextKey, string>> = {}
  for (const [key, schema] of Object.entries(VALIDATORS) as [TextKey, z.ZodType][]) {
    if (!touched.value.has(key))
      continue
    const message = schemaError(schema, form.value[key])
    if (message)
      result[key] = message
  }
  if (triedSave.value) {
    for (const field of ACUITY_FIELDS) {
      if (!result[field] && incompleteChecks(field))
        result[field] = CHECKS_MESSAGE
    }
  }
  return result
})

// ── Low-vision checks ──────────────────────────────────────────────────────
const isAcuityField = (name: TextKey): name is AcuityField => (ACUITY_FIELDS as readonly string[]).includes(name)
const answersOf = (field: AcuityField) => answersFor(form.value.lowVisionResults, field, form.value[field])

/**
 * Low-vision findings of each reading on its own, judged exactly as for the
 * consult page's alert band (by the answers when recorded, else by the code),
 * so a reading flagged there is flagged here as it is typed.
 */
const lowVisionNotes = computed(() => {
  const notes: Partial<Record<TextKey, string>> = {}
  const fields = [...ACUITY_FIELDS, 'rightEyePinhole', 'leftEyePinhole'] as const
  for (const name of fields) {
    const found = isAcuityField(name)
      ? lowVisionFindings({ [name]: form.value[name], lowVisionResults: { [name]: form.value.lowVisionResults[name] } })
      : lowVisionFindings({ [name]: form.value[name] })
    const text = [
      found.nlp.length > 0 && 'No light perception (NLP)',
      found.noCf.length > 0 && 'Unable to count fingers',
      found.noHm.length > 0 && 'No hand movement detected',
      found.hm.length > 0 && 'Hand movement only (HM)',
    ].filter(Boolean).join('. ')
    if (text)
      notes[name] = text
  }
  return notes
})

function setAnswers(field: AcuityField, answers: LowVisionAnswers | null) {
  const next = { ...form.value.lowVisionResults }
  if (answers)
    next[field] = answers
  else
    delete next[field]
  form.value.lowVisionResults = normalizeLowVisionResults(next)
}

/** Typing a reading replaces what the answers stood for, so they are dropped (the API does the same). */
function onReadingInput(name: TextKey) {
  if (isAcuityField(name) && form.value.lowVisionResults[name])
    setAnswers(name, null)
}

function recordCheck(field: AcuityField, check: keyof LowVisionAnswers, answer: boolean | null) {
  const updated = { ...answersOf(field), [check]: answer }
  setAnswers(field, updated)
  // A 6/60 or 6/120 chart reading stays; any other reading is what the answers stand for.
  if (!needsLowVisionChecks(form.value[field]))
    form.value[field] = lowVisionAcuity(updated)
  touched.value.add(field)
}

const createEyesightMutation = useOfflineMutation(createEyesight)
const updateEyesightMutation = useOfflineMutation(updateEyesight)
const saving = computed(() => createEyesightMutation.isPending.value || updateEyesightMutation.isPending.value)

async function submit() {
  if (saving.value || isLoading.value)
    return
  touched.value = new Set(Object.keys(VALIDATORS) as TextKey[])
  triedSave.value = true
  if (Object.keys(errors.value).length) {
    focusFirstInvalid(formEl.value)
    return
  }
  if (!isDirty.value) {
    toast.error('No changes to save.')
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
    // Answers travel with their readings; a reading typed without answers clears them on the server.
    lowVisionResults: lowVisionRequest(data.lowVisionResults),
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
    triedSave.value = false
    load(data)
    draft.clear(data)
    notifySaved(outcome, 'Vision record saved.', 'vision.save')
  }
  catch (error) {
    toast.error(getApiErrorMessage(error, 'Couldn\'t save the vision record. Try again.'))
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
  const afterGlasses = !!guide.value?.afterGlasses
  for (const eye of ['right', 'left'] as const) {
    const reading = values[`${eye}EyeDegree`]
    if (reading === undefined)
      continue
    // After-glasses results go only into the after-glasses fields.
    const field: AcuityField = afterGlasses ? `${eye}EyeDegreeAfterGlasses` : `${eye}EyeDegree`
    form.value[field] = reading
    touched.value.add(field)
    // The guide's answers replace any earlier ones; a reading that did not need them has none.
    setAnswers(field, values.lowVision?.[eye] ?? null)
    if (!afterGlasses) {
      const pinhole = `${eye}EyePinhole` as const
      form.value[pinhole] = values[pinhole] ?? ''
      touched.value.add(pinhole)
    }
  }
  guide.value = null
}
</script>

<template>
  <StateMessage v-if="showLoading" kind="loading" message="Loading vision record…" />
  <form v-else ref="formEl" novalidate aria-label="Vision record" @submit.prevent="submit"
    @keydown.enter="enterMovesToNextField">
    <DraftNotice :restored-at="draft.restoredAt.value" @discard="form = draft.discard()" />
    <AppPanel title="Eyesight" tone="primary" description="Right eye first, then left. VA notation e.g. 6/9, 6/9-2, CF, HM, LP, NLP.">
      <template #actions>
        <!-- text-foreground: the navy header's white text must not carry into the white button. -->
        <Button variant="outline" size="sm" @click="openGuide()">
          <PhEye aria-hidden="true" /> Guided test
        </Button>
      </template>
      <div class="flex flex-col gap-5">
        <FormSection v-for="section in SECTIONS" :key="section.title" :title="section.title">
          <template v-if="section.title === 'Visual acuity after glasses'" #actions>
            <Button variant="outline" size="sm" @click="openGuide(true)">
              <PhEye aria-hidden="true" /> Guided test
            </Button>
          </template>
          <div class="grid grid-cols-1 gap-x-4 gap-y-3 md:grid-cols-2">
            <div v-for="field in section.fields" :key="field.name" class="flex min-w-0 flex-col gap-2">
              <FormField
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
                  :class="lowVisionNotes[field.name] && FLAGGED_INPUT_CLASSES.critical"
                  @input="onReadingInput(field.name)"
                  @blur="touched.add(field.name)"
                />
                <!-- Low-vision findings are critical, as in the consult page's red alert band. -->
                <FlagNote v-if="lowVisionNotes[field.name]" severity="critical">
                  {{ lowVisionNotes[field.name] }}
                </FlagNote>
              </FormField>
              <LowVisionChecks
                v-if="isAcuityField(field.name)"
                :label="field.label"
                :answers="answersOf(field.name)"
                @change="(check, answer) => recordCheck(field.name as AcuityField, check, answer)"
              />
            </div>
          </div>
        </FormSection>
        <FormSection title="Comments">
          <FormField v-slot="{ id }" label="Comments" hide-label>
            <Textarea :id="id" v-model="form.comments" :rows="3" />
          </FormField>
        </FormSection>
      </div>
    </AppPanel>
    <SaveBar>
      <span v-if="isDirty" class="text-xs font-semibold text-warning touch:text-sm">Unsaved changes</span>
      <Button type="submit" variant="success" :disabled="saving">
        <PhFloppyDisk aria-hidden="true" />
        {{ saving ? 'Saving…' : 'Save vision record' }}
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
