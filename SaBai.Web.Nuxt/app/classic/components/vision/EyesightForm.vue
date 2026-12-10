<script lang="ts">
import type { RegisterOptions } from '~/classic/lib/form'
import { visualAcuitySchema, pinholeSchema } from '~/classic/lib/validation/eyesight'
import type { EyesightFormValues } from '~/classic/types/eyesight'
import {
  ACUITY_FIELDS,
  LOW_VISION_CHECKS,
  lowVisionRequest,
  needsLowVisionChecks,
  normalizeLowVisionResults,
  type AcuityField,
  type LowVisionAnswers,
} from '~/utils/lowVision'

const BLANK_EYESIGHT: EyesightFormValues = {
  lowVisionResults: {},
  rightEyeDegreeAfterGlasses: '',
  leftEyeDegreeAfterGlasses: '',
  leftEyeDegree: '',
  rightEyeDegree: '',
  leftEyePinhole: '',
  rightEyePinhole: '',
  leftAstigmatism: '',
  rightAstigmatism: '',
  leftPrescribedGlassesDegree: '',
  rightPrescribedGlassesDegree: '',
  comments: '',
}

// Validate a Visual Acuity field against the shared Zod schema so the client
// and server enforce the exact same rule. Returns true when valid, or the
// error message string RHF should display.
const validateVisualAcuity: RegisterOptions['validate'] = (value: unknown) => {
  const result = visualAcuitySchema.safeParse(value ?? '')
  return result.success || result.error.issues[0]?.message
}

const validatePinhole: RegisterOptions['validate'] = (value: unknown) => {
  const result = pinholeSchema.safeParse(value ?? '')
  return result.success || result.error.issues[0]?.message
}

const isAcuityField = (name: string): name is AcuityField =>
  (ACUITY_FIELDS as readonly string[]).includes(name)

const EYE_SECTIONS: {
  title: string
  fields: {
    name: Exclude<keyof EyesightFormValues, 'lowVisionResults'>
    label: string
    registerOptions?: RegisterOptions
  }[]
}[] = [
  {
    title: 'Visual Acuity',
    fields: [
      {
        name: 'leftEyeDegree',
        label: 'Left Eye Visual Acuity',
        registerOptions: { validate: validateVisualAcuity },
      },
      {
        name: 'rightEyeDegree',
        label: 'Right Eye Visual Acuity',
        registerOptions: { validate: validateVisualAcuity },
      },
    ],
  },
  {
    title: 'Pinhole',
    fields: [
      {
        name: 'leftEyePinhole',
        label: 'Left Eye Pinhole',
        registerOptions: { validate: validatePinhole },
      },
      {
        name: 'rightEyePinhole',
        label: 'Right Eye Pinhole',
        registerOptions: { validate: validatePinhole },
      },
    ],
  },
  {
    title: 'Visual Acuity After Glasses',
    fields: [
      {
        name: 'leftEyeDegreeAfterGlasses',
        label: 'Left Eye After Glasses',
        registerOptions: { validate: validateVisualAcuity },
      },
      {
        name: 'rightEyeDegreeAfterGlasses',
        label: 'Right Eye After Glasses',
        registerOptions: { validate: validateVisualAcuity },
      },
    ],
  },
  {
    title: 'Astigmatism',
    fields: [
      { name: 'leftAstigmatism', label: 'Left Astigmatism' },
      { name: 'rightAstigmatism', label: 'Right Astigmatism' },
    ],
  },
  {
    title: 'Prescribed Glasses (Degree)',
    fields: [
      {
        name: 'leftPrescribedGlassesDegree',
        label: 'Left Prescribed Glasses Degree',
      },
      {
        name: 'rightPrescribedGlassesDegree',
        label: 'Right Prescribed Glasses Degree',
      },
    ],
  },
]
</script>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useFirstLoad } from '~/composables/useFirstLoad'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import {
  saBaiAPIEndpointsEyesightGetByVisitGetEndpointQueryOptions,
  saBaiAPIEndpointsEyesightGetByVisitGetEndpointQueryKey,
  saBaiAPIEndpointsEyesightCreatePostEndpointMutationOptions,
  saBaiAPIEndpointsEyesightUpdateByVisitPatchEndpointMutationOptions,
} from '#classic/sdk-hooks'
import { withNoRecordAsNull } from '~/utils/apiErrors'
import { useFormContext } from '~/classic/lib/form'
import { HiOutlineEye } from '~/classic/icons'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import RHFInput from '~/classic/components/interactive/RHF/RHFInput.vue'
import RHFTextArea from '~/classic/components/interactive/RHF/RHFTextArea.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import toast from '~/classic/lib/toast'
import SnellenGuide from '~/classic/components/vision/SnellenGuide.vue'
import LowVisionControls from '~/classic/components/vision/LowVisionControls.vue'
import type { GuideResults } from '~/classic/lib/utils/snellenGuide'

const props = defineProps<{
  visitId: string
  visitSelect: string
}>()

const {
  handleSubmit,
  formState,
  reset: resetCtx,
  getValues,
  setValue,
} = useFormContext<EyesightFormValues>()!
// React reads `formState.isDirty` on every render, which is what makes the
// form keep it up to date; reading it once here subscribes in the same way.
void formState.isDirty
/** The form's acuity and pinhole values when the guide opened; null while it is closed. */
const guideFrom = ref<{
  afterGlasses: boolean
  current: GuideResults
} | null>(null)

const reset = resetCtx as unknown as (
  values: EyesightFormValues & { visitSelect: string },
) => void

// Fetch the visit's eyesight. The API responds 400 when the visit has no
// eyesight yet; that is an expected "empty form" state, so disable retries
// and let the error fall through to a blank form.
const { data: eyesightData, isLoading: eyesightQueryLoading } = useQuery({
  ...withNoRecordAsNull(saBaiAPIEndpointsEyesightGetByVisitGetEndpointQueryOptions(
    { path: { visitId: props.visitId } },
    apiConfig,
  )),
  enabled: !!props.visitId,
  retry: false,
})

// Only the first load replaces the form with the spinner and loads the record into it. A refetch with no
// data (a failed lookup) turns isLoading on again; reacting to that would remount the form and reset what
// was typed (see useFirstLoad). Later changes to the record itself still reload the form.
const eyesightLoading = useFirstLoad(eyesightQueryLoading)

const queryClient = useQueryClient()

const createEyesightMutation = useMutation(
  saBaiAPIEndpointsEyesightCreatePostEndpointMutationOptions(apiConfig),
)
const updateEyesightMutation = useMutation(
  saBaiAPIEndpointsEyesightUpdateByVisitPatchEndpointMutationOptions(apiConfig),
)
const { isPending: createPending } = createEyesightMutation
const { isPending: updatePending } = updateEyesightMutation

const syncForm = () => {
  if (eyesightLoading.value) return
  reset({
    ...BLANK_EYESIGHT,
    ...eyesightData.value,
    // Records saved before the answers existed have none.
    lowVisionResults: normalizeLowVisionResults(eyesightData.value?.lowVisionResults),
    visitSelect: props.visitSelect,
  })
}
onMounted(syncForm)
watch(
  [eyesightData, eyesightLoading, () => props.visitId, () => props.visitSelect],
  syncForm,
  { flush: 'post' },
) // eyesightData and visitSelect are redundant alongside visitId (both change when visitId changes), but included to satisfy the linter

function openGuide(afterGlasses = false) {
  const values = getValues()
  guideFrom.value = {
    afterGlasses,
    current: {
      rightEyeDegree:
        (afterGlasses ? values.rightEyeDegreeAfterGlasses : values.rightEyeDegree) ?? '',
      leftEyeDegree:
        (afterGlasses ? values.leftEyeDegreeAfterGlasses : values.leftEyeDegree) ?? '',
      rightEyePinhole: afterGlasses ? '' : (values.rightEyePinhole ?? ''),
      leftEyePinhole: afterGlasses ? '' : (values.leftEyePinhole ?? ''),
    },
  }
}

function applyGuide(values: Partial<GuideResults>) {
  const afterGlasses = !!guideFrom.value?.afterGlasses
  for (const eye of ['right', 'left'] as const) {
    const reading = values[`${eye}EyeDegree`]
    if (reading === undefined) continue
    // After-glasses results go only into the after-glasses fields.
    const field: AcuityField = afterGlasses
      ? `${eye}EyeDegreeAfterGlasses`
      : `${eye}EyeDegree`
    setValue(field, reading, { shouldDirty: true, shouldValidate: true })
    // The guide's answers replace any earlier ones; a reading that did not need them has none.
    setLowVisionAnswers(field, values.lowVision?.[eye] ?? null)
    if (!afterGlasses) {
      const pinhole = `${eye}EyePinhole` as const
      setValue(pinhole, values[pinhole] ?? '', {
        shouldDirty: true,
        shouldValidate: true,
      })
    }
  }
  guideFrom.value = null
}

function setLowVisionAnswers(field: AcuityField, answers: LowVisionAnswers | null) {
  const next = { ...normalizeLowVisionResults(getValues('lowVisionResults')) }
  if (answers) next[field] = answers
  else delete next[field]
  setValue('lowVisionResults', next, { shouldDirty: true })
}

/** Typing a reading replaces what the answers stood for, so they are dropped (the API does the same). */
function onReadingChange(name: string) {
  if (isAcuityField(name) && getValues('lowVisionResults')?.[name])
    setLowVisionAnswers(name, null)
}

const onSubmit = (data: EyesightFormValues) => {
  if (!formState.isDirty) {
    toast.error('No form field changed!')
    return
  }

  // A 6/60 or 6/120 reading needs all three checks once it or its answers changed.
  for (const field of ACUITY_FIELDS) {
    if (!needsLowVisionChecks(data[field] ?? '')) continue
    const answers = data.lowVisionResults?.[field]
    const previous = normalizeLowVisionResults(eyesightData.value?.lowVisionResults)[field]
    const changed =
      data[field] !== eyesightData.value?.[field] ||
      LOW_VISION_CHECKS.some(({ key }) => answers?.[key] !== previous?.[key])
    if (changed && LOW_VISION_CHECKS.some(({ key }) => typeof answers?.[key] !== 'boolean')) {
      const label = EYE_SECTIONS.flatMap((section) => section.fields).find(
        (item) => item.name === field,
      )?.label
      toast.error(
        `Complete counting fingers, hand movement, and light perception for ${label} before saving.`,
      )
      return
    }
  }

  const visitId = props.visitId
  const visitSelect = props.visitSelect
  const payload = {
    visitId,
    leftEyeDegree: data.leftEyeDegree || undefined,
    // After-glasses scores follow the pinhole rule: blank is sent as "" so
    // the API clears them on a reassessment.
    leftEyeDegreeAfterGlasses: data.leftEyeDegreeAfterGlasses?.trim() ?? '',
    rightEyeDegreeAfterGlasses: data.rightEyeDegreeAfterGlasses?.trim() ?? '',
    rightEyeDegree: data.rightEyeDegree || undefined,
    // A blank pinhole is sent as "" (the API stores it as null) so that a
    // reassessment clears an old pinhole result; undefined would leave it.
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

  const onSuccess = () => {
    queryClient.invalidateQueries({
      queryKey: saBaiAPIEndpointsEyesightGetByVisitGetEndpointQueryKey({
        path: { visitId },
      }),
    })
    toast.success('Vision record saved successfully!')

    reset({ ...data, visitSelect })
  }
  const onError = (error: unknown) =>
    toast.error(getApiErrorMessage(error, 'Failed to save vision record.'))

  if (!eyesightData.value) {
    createEyesightMutation.mutate({ body: payload }, { onSuccess, onError })
  } else {
    updateEyesightMutation.mutate(
      { path: { visitId }, body: payload },
      { onSuccess, onError },
    )
  }
}
</script>

<template>
  <LoadingSpinner v-if="eyesightLoading" message="Loading vision data" />
  <form v-else class="space-y-8" @submit="handleSubmit(onSubmit)($event)">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <p class="text-sm text-slate-600">Not sure how to measure? The guided test walks you through the Snellen
        chart, right eye first.</p>
      <Button
        title="Guided test"
        colour="white"
        variant="outline"
        size="small"
        :onClick="() => openGuide()"
      >
        <template #icon><HiOutlineEye aria-hidden="true" class="h-4 w-4" /></template>
      </Button>
    </div>

    <section v-for="section in EYE_SECTIONS" :key="section.title" class="space-y-4">
      <h2 class="text-sm font-semibold text-slate-700">{{ section.title }}</h2>
      <Button
        v-if="section.title === 'Visual Acuity After Glasses'"
        title="Guided test"
        colour="white"
        variant="outline"
        size="small"
        :onClick="() => openGuide(true)"
      >
        <template #icon><HiOutlineEye aria-hidden="true" class="h-4 w-4" /></template>
      </Button>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div v-for="field in section.fields" :key="field.name">
          <RHFInput
            :name="field.name"
            :label="field.label"
            type="text"
            :registerOptions="{
              ...field.registerOptions,
              onChange: () => onReadingChange(field.name),
            }"
          />
          <LowVisionControls
            v-if="isAcuityField(field.name)"
            :name="field.name"
            :label="field.label"
          />
        </div>
      </div>
    </section>

    <section class="space-y-4">
      <RHFTextArea name="comments" label="Comments" :rows="3" />
    </section>

    <div class="flex justify-end pt-4 border-t border-slate-100">
      <div class="w-full md:w-44">
        <Button
          type="submit"
          title="Save Records"
          colour="emerald"
          variant="filled"
          :loading="createPending || updatePending"
        />
      </div>
    </div>
    <SnellenGuide
      v-if="guideFrom"
      :current="guideFrom.current"
      :afterGlasses="guideFrom.afterGlasses"
      :onApply="applyGuide"
      :onClose="() => (guideFrom = null)"
    />
  </form>
</template>
