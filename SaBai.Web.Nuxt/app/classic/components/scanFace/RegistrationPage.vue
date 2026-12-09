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

const props = defineProps<{
  imgDetails: string | null
  setImgDetails: (picture: string | null) => void
  setMode: (mode: Mode) => void
}>()

const form = useForm<PatientForm>({
  defaultValues: blankRegistrationFormValues(),
})

const queryClient = useQueryClient()
const { mutateAsync: createMutateAsync, isPending: createIsPending } = useMutation(
  saBaiAPIEndpointsPatientsCreatePostEndpointMutationOptions(apiConfig),
)
const { mutateAsync: updateMutateAsync } = useMutation(
  saBaiAPIEndpointsPatientsUpdatePatchEndpointMutationOptions(apiConfig),
)

const { selectedVillageCodeId } = useVillageCode()
const handleSubmit = async (data: PatientForm) => {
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
  let patient
  try {
    patient = await createMutateAsync({
      body: {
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
      },
    })
  } catch (error) {
    console.error('Error creating patient:', error)
    toast.error(getApiErrorMessage(error, 'Failed to create patient. Please try again.'))
    return
  }

  // The child assessment and puberty go on the visit the registration opened
  // (the remarks were sent with the registration itself).
  const childPatch = toRegistrationPatch(data, blankRegistrationFormValues(), {
    gender: data.gender,
    pediatric: isPediatricDob(data.dateOfBirth),
  })
  delete childPatch.registrationRemarks
  if (Object.keys(childPatch).length > 0) {
    try {
      await updateMutateAsync({
        path: { id: patient.id },
        body: childPatch,
      })
    } catch (error) {
      console.error('Error saving child assessment:', error)
      toast.error(
        'Patient created, but the child assessment and puberty answers could not be saved. You can add them from the patient page.',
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
    toast.error(
      'Patient created, but the consents could not be recorded. Record them under "Privacy & disclosures" on the patient page in the new design.',
    )
  }

  // Store the captured photo and enroll the face. These are best-effort: the
  // patient already exists, so failures shouldn't discard the registration.
  try {
    await setPatientPhotoAndFace(patient.id, imgDetails)
  } catch (error) {
    console.error('Error saving patient photo/face:', error)
    toast.error(
      'Patient created, but the photo or face could not be saved. You can retry from the patient page.',
    )
  }

  toast.success('Patient created successfully!')
  props.setImgDetails(null)
  form.reset(blankRegistrationFormValues())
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
  <FormProvider v-bind="form">
    <form class="space-y-4" @submit="onSubmit">
      <RHFInput name="name" label="Name" type="text" is-required />
      <RHFInput name="identificationNumber" label="Identification Number" type="text" />
      <RHFInput name="contactNo" label="Contact Number" type="text" is-required />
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

      <!-- Submit Button -->
      <div class="flex gap-3 mt-6 justify-center">
        <Button
          type="submit"
          :disabled="createIsPending"
          colour="emerald"
          :title="createIsPending ? 'Creating new patient...' : 'Create New Patient'"
        />
      </div>
    </form>
  </FormProvider>
  <div class="flex gap-3 mt-6 justify-center">
    <Button :on-click="() => setMode(Mode.MATCHING)" colour="indigo" title="Match Instead" />
  </div>
</template>
