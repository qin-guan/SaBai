<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMutation, useQuery } from '@tanstack/vue-query'
import toast from '~/classic/lib/toast'
import { MdPersonSearch } from '~/classic/icons'
import {
  saBaiAPIEndpointsPatientsSearchByFacePostEndpoint,
  saBaiAPIEndpointsVisitsCreatePostEndpoint,
  saBaiAPIEndpointsVisitsHasRecentGetEndpoint,
} from '@sabai/sdk/clients'
import { Mode } from '~/classic/types/scan'
import Button from '~/classic/components/interactive/Button/Button.vue'
import Modal from '~/classic/components/interactive/Modal.vue'
import PatientPhoto from '~/classic/components/PatientPhoto.vue'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import { dataUrlToFile } from '~/classic/lib/api/patientPhoto'
import { useVillageCode } from '~/classic/lib/context/VillageCodeContext'
import { paths } from '~/classic/utils/paths'
import {
  REGISTRATION_REMARKS_MAX_LENGTH,
  normalizeRegistrationRemarks,
} from '~/classic/lib/constants/registration'
import RegistrationRemarksField from './RegistrationRemarksField.vue'
import { formatPatientNameWithId } from '~/classic/lib/utils/patient'
import { TextNodes } from './textNodes'

/**
 * Searches the Qdrant face index for patients matching the captured photo and
 * lets the user open a visit for the best match. Asks for confirmation when
 * the patient already had a visit opened within the last minute.
 */
const props = defineProps<{
  imgDetails: string
  setMode: (mode: Mode) => void
}>()

const router = useRouter()
const { selectedVillageCodeId, isLoading: villageLoading } = useVillageCode()
const duplicateVisitConfirmation = ref<{
  patientId: string
  existingVisitDate: Date | null
} | null>(null)
const isCheckingDuplicate = ref(false)
const registrationRemarks = ref('')
const setRegistrationRemarks = (value: string) => {
  registrationRemarks.value = value
}

const {
  data: searchData,
  isLoading: searchIsLoading,
  isError: searchIsError,
  error: searchError,
  isFetching: searchIsFetching,
  refetch: searchRefetch,
} = useQuery({
  queryKey: computed(() => ['patient-face-search', props.imgDetails]),
  retry: false,
  queryFn: async () => {
    const image = await dataUrlToFile(props.imgDetails, 'face-search')
    const result = await saBaiAPIEndpointsPatientsSearchByFacePostEndpoint({
      ...apiConfig,
      body: { image },
      query: { maxMatches: 5 },
      throwOnError: true,
    }).unwrap()
    return result.matches
  },
})

const { mutateAsync: createVisitMutateAsync, isPending: createVisitIsPending } = useMutation({
  mutationFn: async (patientId: string) => {
    if (!selectedVillageCodeId.value) {
      throw new Error('Please select a village code first.')
    }
    const remarks = normalizeRegistrationRemarks(registrationRemarks.value)
    if (remarks && remarks.length > REGISTRATION_REMARKS_MAX_LENGTH) {
      throw new Error(
        `Registration Remarks must be at most ${REGISTRATION_REMARKS_MAX_LENGTH} characters.`,
      )
    }

    return saBaiAPIEndpointsVisitsCreatePostEndpoint({
      ...apiConfig,
      body: {
        patientId,
        villageCodeId: selectedVillageCodeId.value,
        ...(remarks && { registrationRemarks: remarks }),
      },
      throwOnError: true,
    }).unwrap()
  },
})

const submitCreateVisit = async (patientId: string) => {
  try {
    await createVisitMutateAsync(patientId)
    registrationRemarks.value = ''
    duplicateVisitConfirmation.value = null
    router.push(paths.vitalsDetail(patientId))
  } catch (error) {
    toast.error(getApiErrorMessage(error, 'Failed to start a visit for this patient.'))
  }
}

const handleSelect = async (patientId: string) => {
  if (!selectedVillageCodeId.value) {
    toast.error('Please select a village code before starting a visit.')
    return
  }

  isCheckingDuplicate.value = true
  let recent
  try {
    recent = await saBaiAPIEndpointsVisitsHasRecentGetEndpoint({
      ...apiConfig,
      query: { patientId },
      throwOnError: true,
    }).unwrap()
  } catch {
    // Don't block visit creation if the duplicate check itself fails.
    recent = null
  } finally {
    isCheckingDuplicate.value = false
  }

  if (recent?.hasRecentVisit) {
    duplicateVisitConfirmation.value = {
      patientId,
      existingVisitDate: recent.existingVisitDate ? new Date(recent.existingVisitDate) : null,
    }
    return
  }

  await submitCreateVisit(patientId)
}

const matches = computed(() => searchData.value ?? [])
</script>

<template>
  <div class="mt-6">
    <div class="flex items-center justify-between">
      <h2 class="text-lg font-semibold text-slate-800">Face matches</h2>
      <div class="flex gap-3">
        <Button
          :on-click="() => setMode(Mode.MANUAL)"
          colour="white"
          variant="outline"
          title="Link Existing Patient"
        />
        <Button :on-click="() => setMode(Mode.REGISTERING)" colour="indigo" title="Register New Patient" />
      </div>
    </div>

    <p v-if="searchIsLoading" class="mt-4 text-sm text-slate-500">Searching for matches…</p>

    <div v-if="searchIsError" class="mt-4 flex flex-col items-start gap-3">
      <p class="text-sm text-red-500">{{
        getApiErrorMessage(searchError, 'Face search failed. Try again or register the patient manually.')
      }}</p>
      <!-- Link Existing Patient and Register New Patient stay in the header above. -->
      <Button
        :on-click="() => searchRefetch()"
        colour="emerald"
        variant="outline"
        title="Try again"
        :disabled="searchIsFetching"
      />
    </div>

    <div
      v-if="!searchIsLoading && !searchIsError && matches.length === 0"
      class="flex flex-col items-center gap-3 py-8 text-center"
    >
      <MdPersonSearch class="text-gray-300" :size="64" />
      <p class="text-sm text-gray-500">No matching patients found.</p>
    </div>

    <div v-if="matches.length > 0" class="mt-4 max-w-xl">
      <RegistrationRemarksField
        :value="registrationRemarks"
        :on-change="setRegistrationRemarks"
        :disabled="isCheckingDuplicate || createVisitIsPending"
      />
    </div>

    <ul
      v-if="matches.length > 0"
      class="mt-4 divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200"
    >
      <li v-for="match in matches" :key="match.id" class="flex items-center gap-3 p-3">
        <PatientPhoto :patient-id="match.id" :has-photo="match.hasPhoto" />
        <div class="min-w-0 flex-1">
          <NuxtLink
            :to="paths.patientDetail(match.id)"
            class="block truncate text-sm font-medium text-slate-900 hover:text-indigo-700 hover:underline"
          >{{ formatPatientNameWithId(match.displayId, match.name) }}</NuxtLink>
          <p class="text-xs text-slate-500"><TextNodes
            :parts="[
              String(match.displayId),
              match.villageCode ? ` • ${match.villageCode}` : '',
              ' •',
              ' ',
              String(Math.round(match.similarity * 100)),
              '% match',
            ]"
          /></p>
        </div>
        <Button
          :on-click="() => handleSelect(match.id)"
          colour="emerald"
          :title="isCheckingDuplicate || createVisitIsPending ? 'Starting…' : 'Select'"
          :disabled="isCheckingDuplicate || createVisitIsPending || villageLoading"
        />
      </li>
    </ul>

    <Modal
      v-if="duplicateVisitConfirmation !== null"
      title="Duplicate Visit"
      :on-close="() => (duplicateVisitConfirmation = null)"
    >
      <p class="mb-6 text-slate-700"><TextNodes
        :parts="[
          'A visit already exists for this patient',
          ...(duplicateVisitConfirmation.existingVisitDate
            ? [' ', 'at', ' ', duplicateVisitConfirmation.existingVisitDate.toLocaleTimeString()]
            : []),
          '. Are you sure you want to create another?',
        ]"
      /></p>
      <div class="flex justify-end gap-3">
        <Button colour="red" title="Cancel" :on-click="() => (duplicateVisitConfirmation = null)" />
        <Button
          colour="emerald"
          :title="createVisitIsPending ? 'Creating...' : 'Confirm'"
          :disabled="createVisitIsPending"
          :on-click="() => submitCreateVisit(duplicateVisitConfirmation!.patientId)"
        />
      </div>
    </Modal>
  </div>
</template>
