<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import toast from '~/classic/lib/toast'
import {
  saBaiAPIEndpointsPatientsWithLatestVisitGetEndpointQueryOptions,
  saBaiAPIEndpointsPatientsWithLatestVisitGetEndpointQueryKey,
} from '#classic/sdk-hooks'
import {
  saBaiAPIEndpointsVisitsCreatePostEndpoint,
  saBaiAPIEndpointsVisitsHasRecentGetEndpoint,
} from '@sabai/sdk/clients'
import SearchInput from '~/classic/components/interactive/inputs/SearchInput.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import PatientPhoto from '~/classic/components/PatientPhoto.vue'
import Modal from '~/classic/components/interactive/Modal.vue'
import { Mode } from '~/classic/types/scan'
import { apiConfig } from '~/classic/lib/api/config'
import { livePatientListOptions } from '~/classic/lib/context/PatientsContext'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import { replacePatientPhotoAndFace } from '~/classic/lib/api/patientEnrollment'
import { patientPhotoQueryKey } from '~/classic/lib/api/patientPhoto'
import { useVillageCode } from '~/classic/lib/context/VillageCodeContext'
import useDebounce from '~/classic/hooks/useDebounce'
import { createPatientSearch } from '~/classic/lib/utils/patient-search'
import {
  REGISTRATION_REMARKS_MAX_LENGTH,
  normalizeRegistrationRemarks,
} from '~/classic/lib/constants/registration'
import RegistrationRemarksField from './RegistrationRemarksField.vue'
import { formatPatientNameWithId } from '~/classic/lib/utils/patient'
import { TextNodes } from './textNodes'

/**
 * Fallback when face matching does not find a returning patient: search for
 * them by name or ID, replace their photo and enrolled face with the captured
 * picture, and open a visit.
 */
const props = defineProps<{
  imgDetails: string
  setImgDetails: (picture: string | null) => void
  setMode: (mode: Mode) => void
}>()

const searchText = ref('')
const setSearchText = (text: string) => {
  searchText.value = text
}
const registrationRemarks = ref('')
const setRegistrationRemarks = (value: string) => {
  registrationRemarks.value = value
}
const debouncedSearchText = useDebounce(searchText, 300)
const duplicateVisitConfirmation = ref<{
  patientId: string
  existingVisitDate: Date | null
} | null>(null)
const isCheckingDuplicate = ref(false)

const { selectedVillageCodeId } = useVillageCode()
const queryClient = useQueryClient()
// Kept up to date with other devices; a failed background refresh keeps the
// rows already shown (isLoadingError is only the first load failing).
const { data, isLoading, isLoadingError: isError } = useQuery({
  ...saBaiAPIEndpointsPatientsWithLatestVisitGetEndpointQueryOptions(apiConfig),
  ...livePatientListOptions,
})
const patients = computed(() => data.value?.patients)

const { mutate: updateFaceMutate, isPending: updateFaceIsPending } = useMutation({
  mutationFn: async (patientId: string) => {
    if (!selectedVillageCodeId.value) {
      throw new Error('Please select a village code before submitting.')
    }
    const remarks = normalizeRegistrationRemarks(registrationRemarks.value)
    if (remarks && remarks.length > REGISTRATION_REMARKS_MAX_LENGTH) {
      throw new Error(
        `Registration Remarks must be at most ${REGISTRATION_REMARKS_MAX_LENGTH} characters.`,
      )
    }
    // Faces first: a photo without a usable face (or without biometric
    // consent) is rejected before anything is replaced or a visit opened.
    await replacePatientPhotoAndFace(patientId, props.imgDetails)
    await saBaiAPIEndpointsVisitsCreatePostEndpoint({
      ...apiConfig,
      body: {
        patientId,
        villageCodeId: selectedVillageCodeId.value,
        ...(remarks && { registrationRemarks: remarks }),
      },
      throwOnError: true,
    }).unwrap()
    return patientId
  },
})

const isBusy = computed(() => isCheckingDuplicate.value || updateFaceIsPending.value)

const searchPatients = computed(() => createPatientSearch(patients.value ?? []))
const filteredPatients = computed(() => searchPatients.value(debouncedSearchText.value))

async function handleUpdateFace(patientId: string) {
  if (isBusy.value) return

  if (!selectedVillageCodeId.value) {
    toast.error('Please select a village code before submitting.')
    return
  }

  isCheckingDuplicate.value = true
  try {
    const recent = await saBaiAPIEndpointsVisitsHasRecentGetEndpoint({
      ...apiConfig,
      query: { patientId },
      throwOnError: true,
    }).unwrap()
    if (recent.hasRecentVisit) {
      duplicateVisitConfirmation.value = {
        patientId,
        existingVisitDate: recent.existingVisitDate ? new Date(recent.existingVisitDate) : null,
      }
      return
    }
  } catch {
    // The duplicate check is a guard, not a gate. Continue when it fails
    // so a network error does not block registration.
  } finally {
    isCheckingDuplicate.value = false
  }

  submitUpdateFace(patientId)
}

function submitUpdateFace(patientId: string) {
  if (updateFaceIsPending.value) return

  updateFaceMutate(patientId, {
    onSuccess() {
      toast.success('Face updated and visit created successfully!')
      void queryClient.invalidateQueries({
        queryKey: saBaiAPIEndpointsPatientsWithLatestVisitGetEndpointQueryKey(),
      })
      void queryClient.invalidateQueries({
        queryKey: patientPhotoQueryKey(patientId),
      })
      duplicateVisitConfirmation.value = null
      registrationRemarks.value = ''
      props.setImgDetails(null)
      props.setMode(Mode.MATCHING)
    },
    onError(error) {
      console.error('Error updating patient face:', error)
      duplicateVisitConfirmation.value = null
      // The API explains a missing face (retake) or missing consent.
      toast.error(getApiErrorMessage(error, 'Failed to update face. Please try again.'))
    },
  })
}

const query = computed(() => debouncedSearchText.value.trim())
</script>

<template>
  <div class="mt-8">
    <h2 class="mb-2 text-xl font-bold text-slate-900">Link existing patient</h2>
    <p class="mb-4 text-sm text-slate-500">
      Search by patient name or ID. Updating a face replaces their photo and creates a visit.
    </p>
    <div class="max-w-xl space-y-4">
      <SearchInput
        :search-text="searchText"
        :set-search-text="setSearchText"
        placeholder="Search by name or ID"
        class-name="w-full"
        input-class-name="w-full px-3 py-2"
      />
      <RegistrationRemarksField
        :value="registrationRemarks"
        :on-change="setRegistrationRemarks"
        :disabled="isBusy"
      />
    </div>
    <template v-if="!query" />
    <p v-else-if="isLoading" class="mt-4 text-sm text-slate-500">Loading patients...</p>
    <p v-else-if="isError" class="mt-4 text-sm text-red-600">Could not load patients. Please try again.</p>
    <p v-else-if="filteredPatients.length === 0" class="mt-4 text-sm text-slate-500">No matching patients found.</p>
    <ul v-else class="mt-4 flex max-h-[60vh] flex-col gap-2 overflow-y-auto">
      <li
        v-for="patient in filteredPatients"
        :key="patient.id"
        class="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2"
      >
        <div class="flex min-w-0 items-center gap-3">
          <PatientPhoto
            :patient-id="patient.id"
            :has-photo="patient.hasPhoto"
            :height="48"
            :width="48"
            class-name="h-12 w-12 rounded-lg border border-slate-200 object-cover"
          />
          <div class="min-w-0">
            <p class="truncate text-sm font-medium text-slate-900">{{
              formatPatientNameWithId(patient.displayId, patient.name)
            }}</p>
            <p class="text-xs text-slate-500">{{
              `ID: ${patient.displayId}${patient.identificationNumber ? ` • ${patient.identificationNumber}` : ''}`
            }}</p>
          </div>
        </div>
        <Button
          colour="emerald"
          :title="updateFaceIsPending ? 'Updating...' : 'Update face'"
          :disabled="isBusy"
          :on-click="() => handleUpdateFace(patient.id)"
        />
      </li>
    </ul>
    <div class="mt-6 flex gap-3">
      <Button colour="indigo" title="Match Instead" :disabled="isBusy" :on-click="() => setMode(Mode.MATCHING)" />
    </div>
    <Modal
      v-if="duplicateVisitConfirmation !== null"
      title="Duplicate Visit"
      :on-close="
        () => {
          if (!updateFaceIsPending) {
            duplicateVisitConfirmation = null
          }
        }
      "
    >
      <p class="mb-6 text-slate-700"><TextNodes
        :parts="[
          'A visit already exists for this patient',
          ...(duplicateVisitConfirmation.existingVisitDate
            ? [' ', 'at', ' ', duplicateVisitConfirmation.existingVisitDate.toLocaleTimeString()]
            : []),
          '. Updating their face will also create another visit. Are you sure?',
        ]"
      /></p>
      <div class="flex justify-end gap-3">
        <Button
          colour="red"
          title="Cancel"
          :disabled="updateFaceIsPending"
          :on-click="() => (duplicateVisitConfirmation = null)"
        />
        <Button
          colour="emerald"
          :title="updateFaceIsPending ? 'Updating...' : 'Confirm'"
          :disabled="updateFaceIsPending"
          :on-click="() => submitUpdateFace(duplicateVisitConfirmation!.patientId)"
        />
      </div>
    </Modal>
  </div>
</template>
