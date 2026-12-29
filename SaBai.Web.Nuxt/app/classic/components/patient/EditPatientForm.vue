<script setup lang="ts">
import { gradedScreeningsForDob } from '~/utils/gradedScreenings'
import { computed, ref } from 'vue'
import { useForm, FormProvider } from '~/classic/lib/form'
import toast from '~/classic/lib/toast'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import {
  saBaiAPIEndpointsPatientsGetEndpointQueryKey,
  saBaiAPIEndpointsPatientsListGetEndpointQueryKey,
  saBaiAPIEndpointsPatientsUpdatePatchEndpointMutationOptions,
} from '#classic/sdk-hooks'
import type { SaBaiAPIEndpointsPatientsGetResponse } from '@sabai/sdk/types'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage, getApiErrorStatus } from '~/classic/lib/api/errors'
import { patientPhotoQueryKey } from '~/classic/lib/api/patientPhoto'
import { setPatientPhotoAndFace } from '~/classic/lib/api/patientEnrollment'
import RHFInput from '~/classic/components/interactive/RHF/RHFInput.vue'
import RHFDropdown from '~/classic/components/interactive/RHF/RHFDropdown.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import WebcamInput from '~/classic/components/interactive/inputs/WebcamInput.vue'
import PatientRegistrationFields from '~/classic/components/patient/PatientRegistrationFields.vue'
import { isPediatricDob } from '~/classic/components/patient/patientRegistrationFields'
import {
  toRegistrationFormValues,
  toRegistrationPatch,
  type RegistrationFormValues,
} from '~/classic/lib/mappers/patient.mapper'
import { toDateInputValue } from '~/classic/lib/utils/patient'

type Patient = SaBaiAPIEndpointsPatientsGetResponse

type EditPatientFormValues = {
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

/**
 * Reusable form for editing an existing patient's details. Prefills
 * from the given patient and persists via the SDK patients update endpoint.
 * Optionally captures a new photo, which is stored in RustFS and enrolled as a
 * face for the patient.
 */
const props = withDefaults(
  defineProps<{
    patient: Patient
    onSuccess?: () => void
  }>(),
  { onSuccess: undefined },
)

const newPhoto = ref<string | null>(null)
const setNewPhoto = (picture: string | null) => {
  newPhoto.value = picture
}

// Registration values as loaded; only what differs from them is sent.
const initialRegistration = computed(() => toRegistrationFormValues(props.patient))

const form = useForm<EditPatientFormValues>({
  defaultValues: {
    ...initialRegistration.value,
    name: props.patient.name,
    identificationNumber: props.patient.identificationNumber ?? '',
    contactNo: props.patient.contactNo ?? '',
    gender: props.patient.gender,
    drugAllergy: props.patient.drugAllergy,
    // <input type="date"> only accepts a yyyy-MM-dd value; patient.dateOfBirth
    // arrives as an ISO string, so convert it or the field renders blank.
    dateOfBirth: toDateInputValue(props.patient.dateOfBirth),
    hasPoorCard: props.patient.hasPoorCard,
    hasBS2Card: props.patient.hasBS2Card,
    hasSabaiCard: props.patient.hasSabaiCard,
  },
})

const queryClient = useQueryClient()
const updateMutation = useMutation(
  saBaiAPIEndpointsPatientsUpdatePatchEndpointMutationOptions(apiConfig),
)
const isPending = updateMutation.isPending

const handleSubmit = async (data: EditPatientFormValues) => {
  const patient = props.patient
  try {
    await updateMutation.mutateAsync({
      path: { id: patient.id },
      body: {
        name: data.name,
        // Blank clears the saved number (the API stores it as null).
        identificationNumber: data.identificationNumber.trim(),
        contactNo: data.contactNo,
        gender: data.gender,
        dateOfBirth: new Date(data.dateOfBirth).toISOString(),
        drugAllergy: data.drugAllergy,
        hasPoorCard: data.hasPoorCard,
        hasBS2Card: data.hasBS2Card,
        hasSabaiCard: data.hasSabaiCard,
        ...toRegistrationPatch(data, initialRegistration.value, {
          gender: data.gender,
          pediatric: isPediatricDob(data.dateOfBirth),
          screenings: gradedScreeningsForDob(data.dateOfBirth, data.gender),
        }),
      },
    })
  } catch (error) {
    console.error('Error updating patient:', error)
    // Surface a known conflict directly (a duplicate ID, or registration
    // fields on a patient with no visit); fall back to a generic message
    // otherwise.
    toast.error(
      getApiErrorStatus(error) === 409
        ? getApiErrorMessage(
            error,
            'Failed to update patient. Please try again.',
          )
        : 'Failed to update patient. Please try again.',
    )
    return
  }

  if (newPhoto.value) {
    try {
      await setPatientPhotoAndFace(patient.id, newPhoto.value)
      queryClient.invalidateQueries({
        queryKey: patientPhotoQueryKey(patient.id),
      })
      setNewPhoto(null)
    } catch (error) {
      console.error('Error saving patient photo/face:', error)
      toast.error(
        getApiErrorMessage(
          error,
          'Patient updated, but the photo or face could not be saved.',
        ),
      )
    }
  }

  queryClient.invalidateQueries({
    queryKey: saBaiAPIEndpointsPatientsGetEndpointQueryKey({
      path: { id: patient.id },
    }),
  })
  queryClient.invalidateQueries({
    queryKey: saBaiAPIEndpointsPatientsListGetEndpointQueryKey({}),
  })
  toast.success('Patient details updated successfully!')
  props.onSuccess?.()
}

function onSubmit(e: Event) {
  e.preventDefault()
  form.handleSubmit(handleSubmit)(e)
}
</script>

<template>
  <FormProvider v-bind="form">
    <form class="space-y-4" @submit="onSubmit">
      <div class="grid grid-cols-2 gap-x-6 gap-y-6">
        <RHFInput name="name" label="Name" type="text" isRequired />
        <RHFInput
          name="identificationNumber" digits-only placeholder="eg. 100123456"
          label="Identification Number"
          type="text"
        />
        <RHFInput
          name="contactNo" digits-only placeholder="eg 088234567"
          label="Contact Number"
          type="text"
        />
        <RHFDropdown
          name="gender"
          label="Gender"
          :dropdownOptions="[
            { label: 'Male', value: 'male' },
            { label: 'Female', value: 'female' },
          ]"
          isRequired
        />
        <RHFInput
          name="drugAllergy"
          label="Drug Allergy"
          type="text"
          isRequired
        />
        <RHFInput
          name="dateOfBirth"
          label="Date of Birth"
          type="date"
          isRequired
        />
        <RHFInput
          name="hasPoorCard"
          label="Has POOR Card?"
          type="checkbox"
          className="flex flex-row-reverse"
        />
        <RHFInput
          name="hasBS2Card"
          label="Has BS2 Card?"
          type="checkbox"
          className="flex flex-row-reverse"
        />
        <RHFInput
          name="hasSabaiCard"
          label="Has Sabai Card?"
          type="checkbox"
          className="flex flex-row-reverse"
        />
      </div>

      <PatientRegistrationFields />

      <div class="border-t border-slate-100 pt-6">
        <h3 class="mb-1 text-sm font-semibold text-slate-700">
          Profile photo &amp; face
        </h3>
        <p class="mb-4 text-xs text-slate-500">
          {{
            patient.hasPhoto
              ? "Capture a new photo to replace the current one and re-enroll the patient's face."
              : "Capture a photo to set the patient's profile photo and enroll their face."
          }}
        </p>
        <WebcamInput
          :imageDetails="newPhoto"
          :setImageDetails="setNewPhoto"
          :autoOpenCamera="false"
          :size="240"
        />
      </div>

      <div class="flex gap-3 mt-6 justify-center">
        <Button
          type="submit"
          :disabled="isPending"
          colour="emerald"
          :title="isPending ? 'Saving...' : 'Save Changes'"
        />
      </div>
    </form>
  </FormProvider>
</template>
