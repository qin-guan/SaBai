<script lang="ts">
import type { RegistrationFormValues } from '~/classic/lib/mappers/patient.mapper'

export type PatientForm = {
  name: string
  identificationNumber: string
  contactNo: string
  gender: 'male' | 'female'
  drugAllergy: string
  dateOfBirth: string
  hasPoorCard: boolean
  hasBS2Card: boolean
  hasSabaiCard: boolean
} & RegistrationFormValues
</script>

<script setup lang="ts">
import { gradedScreeningsForDob } from '~/utils/gradedScreenings'
import { ref } from 'vue'
import { useForm, FormProvider } from '~/classic/lib/form'
import toast from '~/classic/lib/toast'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import {
  saBaiAPIEndpointsPatientsCreatePostEndpointMutationOptions,
  saBaiAPIEndpointsPatientsListGetEndpointQueryKey,
  saBaiAPIEndpointsPatientsUpdatePatchEndpointMutationOptions,
} from '#classic/sdk-hooks'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import { recordAllConsents, setPatientPhotoAndFace } from '~/classic/lib/api/patientEnrollment'
import RHFInput from '~/classic/components/interactive/RHF/RHFInput.vue'
import RHFDropdown from '~/classic/components/interactive/RHF/RHFDropdown.vue'
import RHFTextArea from '~/classic/components/interactive/RHF/RHFTextArea.vue'
import {
  REGISTRATION_REMARKS_MAX_LENGTH,
  normalizeRegistrationRemarks,
} from '~/classic/lib/constants/registration'
import { Mode } from '~/classic/types/scan'
import { useVillageCode } from '~/classic/lib/context/VillageCodeContext'
import Button from '~/classic/components/interactive/Button/Button.vue'
import { isFutureDate } from '~/classic/lib/utils/date'
import ChildRegistrationFields from '~/classic/components/patient/ChildRegistrationFields.vue'
import { isPediatricDob } from '~/classic/components/patient/patientRegistrationFields'
import { blankRegistrationFormValues, toRegistrationPatch } from '~/classic/lib/mappers/patient.mapper'
import {
  createRegistrationAttempt,
  registrationCorrections,
  registrationErrorMessage,
} from '~/classic/lib/utils/registrationAttempt'
import { paths } from '~/classic/utils/paths'

const props = defineProps<{
  imgDetails: string | null
  setImgDetails: (picture: string | null) => void
  setMode: (mode: Mode) => void
}>()

/**
 * Every field of the form, blank. `reset` only clears the fields it is given
 * a value for: one left out keeps what was typed, and a form still showing the
 * patient just created invites registering them a second time.
 */
const blankPatientForm = () =>
  ({
    name: '',
    identificationNumber: '',
    contactNo: '',
    gender: undefined,
    drugAllergy: '',
    dateOfBirth: '',
    hasPoorCard: false,
    hasBS2Card: false,
    hasSabaiCard: false,
    ...blankRegistrationFormValues(),
  }) as Partial<PatientForm> as PatientForm

const form = useForm<PatientForm>({
  defaultValues: blankPatientForm(),
})

const queryClient = useQueryClient()
const { mutateAsync: createMutateAsync } = useMutation(
  saBaiAPIEndpointsPatientsCreatePostEndpointMutationOptions(apiConfig),
)
const { mutateAsync: updateMutateAsync } = useMutation(
  saBaiAPIEndpointsPatientsUpdatePatchEndpointMutationOptions(apiConfig),
)

const { selectedVillageCodeId } = useVillageCode()

// The patient and visit ids of the registration being made, kept across
// retries so a resubmitted form finds the patient it already created.
const attempt = createRegistrationAttempt()
// True from the submit until every step (create, child assessment, consents,
// photo and face) has finished: the form must not be submitted again meanwhile.
const isSubmitting = ref(false)
// Why the last submit did not create a patient; stays until the next submit.
const submitError = ref<string | null>(null)
// The patient the last submit created, and the steps after it that failed;
// stays until the next submit.
const lastCreated = ref<{ id: string, name: string, displayId: string, problems: string[] } | null>(null)

const handleSubmit = async (data: PatientForm) => {
  if (isSubmitting.value) return
  isSubmitting.value = true
  submitError.value = null
  lastCreated.value = null
  try {
    await register(data)
  } finally {
    isSubmitting.value = false
  }
}

const register = async (data: PatientForm) => {
  // The picture as it was when the form was submitted (React's render closure).
  const imgDetails = props.imgDetails
  if (!imgDetails) {
    toast.error('Please capture a face image before submitting.')
    return
  }

  const villageCodeId = selectedVillageCodeId.value
  if (!villageCodeId) {
    toast.error('Please select a village code before submitting.')
    return
  }

  const remarks = normalizeRegistrationRemarks(data.registrationRemarks)
  const body = {
    ...attempt.ids(),
    name: data.name,
    identificationNumber: data.identificationNumber.trim() || undefined,
    contactNo: data.contactNo,
    gender: data.gender,
    dateOfBirth: new Date(data.dateOfBirth).toISOString(),
    drugAllergy: data.drugAllergy,
    hasPoorCard: data.hasPoorCard,
    hasBS2Card: data.hasBS2Card,
    hasSabaiCard: data.hasSabaiCard,
    toGetReport: false,
    villageCodeId,
    ...(remarks && { registrationRemarks: remarks }),
  }
  let patient
  try {
    patient = await createMutateAsync({ body })
  } catch (error) {
    console.error('Error creating patient:', error)
    // A refusal ends the registration; with no answer the ids are kept, so
    // pressing the button again cannot create a second patient.
    attempt.failed(error)
    submitError.value = registrationErrorMessage(error)
    toast.error(submitError.value)
    return
  }
  attempt.finish()
  const created = { id: patient.id, name: data.name.trim(), displayId: patient.displayId }
  const problems: string[] = []
  lastCreated.value = { ...created, problems }
  const reportProblem = (message: string) => {
    problems.push(message)
    lastCreated.value = { ...created, problems: [...problems] }
    toast.error(`Patient created, but ${message}`)
  }

  // The registration was answered from a patient an earlier, unconfirmed
  // submit had saved: bring it up to date with the form as submitted now.
  const corrections = registrationCorrections(body, patient)

  // The child assessment and puberty go on the visit the registration opened
  // (the remarks were sent with the registration itself).
  const childPatch = toRegistrationPatch(data, blankRegistrationFormValues(), {
    gender: data.gender,
    pediatric: isPediatricDob(data.dateOfBirth),
    screenings: gradedScreeningsForDob(data.dateOfBirth, data.gender),
  })
  delete childPatch.registrationRemarks
  const hasCorrections = Object.keys(corrections).length > 0
  if (hasCorrections || Object.keys(childPatch).length > 0) {
    try {
      await updateMutateAsync({
        path: { id: patient.id },
        body: { ...corrections, ...childPatch },
      })
    } catch (error) {
      console.error('Error saving child assessment:', error)
      reportProblem(
        hasCorrections
          ? `the latest changes to the form could not be saved (${getApiErrorMessage(error, 'no answer from the server')}). Check the details on the patient page.`
          : 'the child assessment and puberty answers could not be saved. You can add them from the patient page.',
      )
    }
  }

  queryClient.invalidateQueries({
    queryKey: saBaiAPIEndpointsPatientsListGetEndpointQueryKey({}),
  })

  // All consents are taken as given at registration. They are recorded before
  // the face is enrolled, which the API only allows with face recognition consent.
  try {
    await recordAllConsents(patient.id)
  } catch (error) {
    console.error('Error recording consents:', error)
    reportProblem(
      'the consents could not be recorded. Record them under "Privacy & disclosures" on the patient page in the new design.',
    )
  }

  // Store the captured photo and enroll the face. These are best-effort: the
  // patient already exists, so failures shouldn't discard the registration.
  try {
    await setPatientPhotoAndFace(patient.id, imgDetails)
  } catch (error) {
    console.error('Error saving patient photo/face:', error)
    reportProblem('the photo or face could not be saved. You can retry from the patient page.')
  }

  toast.success('Patient created successfully!')
  props.setImgDetails(null)
  form.reset(blankPatientForm())
}

function onSubmit(e: Event) {
  e.preventDefault()
  form.handleSubmit(handleSubmit)(e)
}

const dateOfBirthOptions = {
  validate: (value: string) => !isFutureDate(value) || 'Date of Birth cannot be in the future',
}
const registrationRemarksOptions = {
  validate: (value?: string) =>
    (value ?? '').trim().length <= REGISTRATION_REMARKS_MAX_LENGTH ||
    `Registration Remarks must be at most ${REGISTRATION_REMARKS_MAX_LENGTH} characters`,
}
const genderOptions = [
  { label: 'Male', value: 'male' },
  { label: 'Female', value: 'female' },
]
</script>

<template>
  <div
    v-if="lastCreated"
    role="status"
    :class="[
      'mt-4 rounded-lg border px-4 py-3 text-sm',
      lastCreated.problems.length > 0
        ? 'border-amber-300 bg-amber-50 text-amber-900'
        : 'border-emerald-200 bg-emerald-50 text-emerald-800',
    ]"
  >
    <p>
      <span class="font-semibold">Patient created: {{ lastCreated.displayId }} {{ lastCreated.name }}.</span>
      Do not register this patient again.
      <NuxtLink :to="paths.patientDetail(lastCreated.id)" class="underline">Open patient</NuxtLink>
    </p>
    <ul v-if="lastCreated.problems.length > 0" class="mt-1 list-disc pl-5">
      <li v-for="problem in lastCreated.problems" :key="problem">But {{ problem }}</li>
    </ul>
  </div>
  <FormProvider v-bind="form">
    <form class="space-y-4" @submit="onSubmit">
      <RHFInput name="name" label="Name" type="text" is-required />
      <RHFInput name="identificationNumber" digits-only placeholder="eg. 100123456" label="Identification Number" type="text" />
      <RHFInput name="contactNo" digits-only placeholder="eg 088234567" label="Contact Number" type="text" />
      <RHFDropdown name="gender" label="Gender" :dropdown-options="genderOptions" is-required />
      <RHFInput name="drugAllergy" label="Drug Allergy" type="text" is-required />
      <RHFInput
        name="dateOfBirth"
        label="Date of Birth"
        type="date"
        is-required
        :register-options="dateOfBirthOptions"
      />
      <RHFTextArea
        name="registrationRemarks"
        label="Registration Remarks"
        :rows="3"
        placeholder="Optional notes from registration"
        :register-options="registrationRemarksOptions"
      />
      <ChildRegistrationFields />
      <div class="rounded-lg border border-gray-200 bg-gray-50 divide-y divide-gray-200">
        <RHFInput name="hasPoorCard" label="Has POOR Card?" type="checkbox" />
        <RHFInput name="hasBS2Card" label="Has BS2 Card?" type="checkbox" />
        <RHFInput name="hasSabaiCard" label="Has Sabai Card?" type="checkbox" />
      </div>

      <p
        v-if="submitError"
        role="alert"
        class="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
      >
        {{ submitError }}
      </p>

      <!-- Submit Button -->
      <div class="flex gap-3 mt-6 justify-center">
        <Button
          type="submit"
          :disabled="isSubmitting"
          colour="emerald"
          :title="isSubmitting ? 'Creating new patient...' : 'Create New Patient'"
        />
      </div>
    </form>
  </FormProvider>
  <div class="flex gap-3 mt-6 justify-center">
    <Button :on-click="() => setMode(Mode.MATCHING)" :disabled="isSubmitting" colour="indigo" title="Match Instead" />
  </div>
</template>
