<script setup lang="ts">
import { computed, ref } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { saBaiAPIEndpointsPatientsGetEndpointQueryOptions } from '#classic/sdk-hooks'
import type { SaBaiAPIEndpointsPatientsGetResponse } from '@sabai/sdk/types'
import { apiConfig } from '~/classic/lib/api/config'
import Button from '~/classic/components/interactive/Button/Button.vue'
import Modal from '~/classic/components/interactive/Modal.vue'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import EditPatientForm from '~/classic/components/patient/EditPatientForm.vue'

type Patient = SaBaiAPIEndpointsPatientsGetResponse

/**
 * "Edit Patient Details" button that opens `EditPatientForm` in a modal.
 * Pass `patient` when the page already has it, so it is not fetched again, or
 * `patientId` to fetch the patient when the modal opens.
 */
const props = withDefaults(
  defineProps<{
    /** The patient to edit, for pages that have already loaded it. */
    patient?: Patient
    /** The id of the patient to edit, for pages that only have the id. The
     * patient is fetched when the modal opens. */
    patientId?: string
    /** Runs after the patient is saved, e.g. to refresh queries that also show
     * patient details. */
    onSaved?: () => void
  }>(),
  { patient: undefined, patientId: undefined, onSaved: undefined },
)

const isEditing = ref(false)
const shouldFetch = computed(() => props.patientId !== undefined)
const { data: fetchedPatient, isLoading } = useQuery(
  computed(() => ({
    ...saBaiAPIEndpointsPatientsGetEndpointQueryOptions(
      { path: { id: props.patientId ?? '' } },
      apiConfig,
    ),
    enabled: isEditing.value && shouldFetch.value,
  })),
)
const patient = computed(() => props.patient ?? fetchedPatient.value)

function onSuccess() {
  isEditing.value = false
  props.onSaved?.()
}
</script>

<template>
  <Button
    title="Edit Patient Details"
    colour="indigo"
    :on-click="() => (isEditing = true)"
    className="shrink-0 max-w-min text-center sm:max-w-none"
  />
  <Modal
    v-if="isEditing"
    title="Edit Patient Details"
    :on-close="() => (isEditing = false)"
    maxWidthClassName="max-w-2xl"
  >
    <LoadingSpinner v-if="shouldFetch && isLoading" message="Loading patient..." className="p-8" />
    <p v-else-if="!patient" class="p-8 text-center font-semibold text-red-500">
      Patient not found
    </p>
    <EditPatientForm v-else :patient="patient" :on-success="onSuccess" />
  </Modal>
</template>
