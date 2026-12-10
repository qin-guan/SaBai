<script lang="ts">
import type { RegisterOptions } from '~/classic/lib/form'
import { visualAcuitySchema, pinholeSchema } from '~/classic/lib/validation/eyesight'
import type { EyesightFormValues } from '~/classic/types/eyesight'
import type { GuideResults } from '~/classic/lib/utils/snellenGuide'
import {
  ACUITY_FIELDS,
  lowVisionFromApi,
  needsLowVisionChecks,
  type AcuityField,
  type LowVisionAnswers,
  type LowVisionResults,
} from '~/classic/lib/utils/lowVision'

const BLANK_EYESIGHT: EyesightFormValues = {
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
  lowVisionResults: null,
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

const EYE_SECTIONS: {
  title: string
  fields: {
    name: keyof EyesightFormValues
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

const ACUITY_LABELS: Record<AcuityField, string> = {
  leftEyeDegree: 'Left Eye Visual Acuity',
  rightEyeDegree: 'Right Eye Visual Acuity',
  leftEyeDegreeAfterGlasses: 'Left Eye After Glasses',
  rightEyeDegreeAfterGlasses: 'Right Eye After Glasses',
}

const isAcuityField = (name: string): name is AcuityField =>
  (ACUITY_FIELDS as readonly string[]).includes(name)

/**
 * The answers to send: one entry per reading, null where there are none. A
 * reading sent without answers clears its stored answers, so every reading that
 * still has answers must be sent with them.
 */
function lowVisionPayload(results: LowVisionResults | null | undefined) {
  const out: Record<string, LowVisionAnswers | null> = {}
  for (const field of ACUITY_FIELDS) out[field] = results?.[field] ?? null
  return out
}
</script>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import {
  saBaiAPIEndpointsEyesightGetByVisitGetEndpointQueryOptions,
  saBaiAPIEndpointsEyesightGetByVisitGetEndpointQueryKey,
  saBaiAPIEndpointsEyesightCreatePostEndpointMutationOptions,
  saBaiAPIEndpointsEyesightUpdateByVisitPatchEndpointMutationOptions,
} from '#classic/sdk-hooks'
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
const { data: eyesightData, isLoading: eyesightLoading } = useQuery({
  ...saBaiAPIEndpointsEyesightGetByVisitGetEndpointQueryOptions(
    { path: { visitId: props.visitId } },
    apiConfig,
  ),
  enabled: !!props.visitId,
  retry: false,
})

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
    lowVisionResults: lowVisionFromApi(eyesightData.value?.lowVisionResults),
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
  for (const eye of ['right', 'left'] as const) {
    const acuity = values[`${eye}EyeDegree`]
    if (acuity === undefined) continue
    const field: AcuityField = guideFrom.value?.afterGlasses
      ? `${eye}EyeDegreeAfterGlasses`
      : `${eye}EyeDegree`
    setValue(field, acuity, { shouldDirty: true, shouldValidate: true })
    setValue(
      'lowVisionResults',
      {
        ...getValues('lowVisionResults'),
        [field]: values.lowVision?.[eye] ?? null,
      },
      { shouldDirty: true },
    )
    if (!guideFrom.value?.afterGlasses) {
      const pinhole = `${eye}EyePinhole` as const
      setValue(pinhole, values[pinhole] ?? '', {
        shouldDirty: true,
        shouldValidate: true,
      })
    }
  }
  guideFrom.value = null
}

/** Typing a reading by hand discards its recorded answers. */
function onReadingChange(name: string) {
  if (isAcuityField(name)) {
    setValue(
      'lowVisionResults',
      {
        ...getValues('lowVisionResults'),
        [name]: null,
      },
      { shouldDirty: true },
    )
  }
}

const onSubmit = (data: EyesightFormValues) => {
  if (!formState.isDirty) {
    toast.error('No form field changed!')
    return
  }

  // Changed 6/60 and 6/120 readings need all three low-vision checks.
  const previousAnswers = lowVisionFromApi(eyesightData.value?.lowVisionResults)
  for (const field of ACUITY_FIELDS) {
    if (!needsLowVisionChecks(data[field] ?? '')) continue
    const answers = data.lowVisionResults?.[field]
    const previous = previousAnswers[field]
    const checks = ['fingers', 'hand', 'light'] as const
    const changed =
      (data[field] ?? '') !== (eyesightData.value?.[field] ?? '') ||
      checks.some((check) => answers?.[check] !== previous?.[check])
    if (
      changed &&
      checks.some((check) => typeof answers?.[check] !== 'boolean')
    ) {
      toast.error(
        `Complete counting fingers, hand movement, and light perception for ${ACUITY_LABELS[field]} before saving.`,
      )
      return
    }
  }

  const visitId = props.visitId
  const visitSelect = props.visitSelect
  const payload = {
    visitId,
    lowVisionResults: lowVisionPayload(data.lowVisionResults),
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
  }

  const onSuccess = (saved?: unknown) => {
    queryClient.invalidateQueries({
      queryKey: saBaiAPIEndpointsEyesightGetByVisitGetEndpointQueryKey({
        path: { visitId },
      }),
    })
    toast.success('Vision record saved successfully!')


    // Prefer the saved record: the API turns answers into the acuity they
    // stand for, which the form should now show.
    const record =
      saved && typeof saved === 'object' && 'visitId' in saved
        ? (saved as NonNullable<typeof eyesightData.value>)
        : null
    reset(
      record
        ? {
            ...BLANK_EYESIGHT,
            ...record,
            lowVisionResults: lowVisionFromApi(record.lowVisionResults),
            visitSelect,
          }
        : { ...data, visitSelect },
    )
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
