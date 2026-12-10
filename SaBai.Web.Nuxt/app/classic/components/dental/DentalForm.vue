<script setup lang="ts">
import { computed, watch } from 'vue'
import { useFirstLoad } from '~/composables/useFirstLoad'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import {
  saBaiAPIEndpointsDentalGetByVisitGetEndpointQueryKey,
  saBaiAPIEndpointsDentalGetByVisitGetEndpointQueryOptions,
  saBaiAPIEndpointsDentalUpsertByVisitPutEndpointMutationOptions,
} from '#classic/sdk-hooks'
import { withNoRecordAsNull } from '~/utils/apiErrors'
import type { SaBaiAPIEndpointsDentalDentalConsultResponse } from '@sabai/sdk/types'
import { FormProvider, useForm } from '~/classic/lib/form'
import toast from '~/classic/lib/toast'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage, getApiErrorStatus } from '~/classic/lib/api/errors'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import DentalAttachments from './DentalAttachments.vue'
import DentalReferrals from './DentalReferrals.vue'
import MouthPhotoSection from './MouthPhotoSection.vue'
import Card from './DentalCard.vue'
import ChipGroup from './DentalChipGroup.vue'
import SelectField from './DentalSelectField.vue'
import TextField from './DentalTextField.vue'
import DiagnosisList from './DentalDiagnosisList.vue'
import {
  SECTIONS,
  inputClass,
  toFormValues,
  toRequest,
  type DentalFormValues,
} from './dentalForm'
import {
  BRUSHING_FREQUENCY,
  BRUSHING_FREQUENCY_LABEL,
  EXTRAORAL_EXAM,
  HISTORY_YES_NO,
  INTRAORAL_EXAM,
  SUGAR_CONSUMPTION,
  TREATMENTS,
  TREATMENT_STATUS,
  YES_NO,
  YES_NO_UNKNOWN,
} from './dentalOptions'

type Response = SaBaiAPIEndpointsDentalDentalConsultResponse

/**
 * The dental station's consultation for one visit. Loads any saved consultation
 * and saves the whole form back with a single PUT.
 */
const props = defineProps<{
  visitId: string
  patientId: string
}>()

const methods = useForm<DentalFormValues>({
  defaultValues: toFormValues(null),
})
const { reset, handleSubmit, register } = methods
const queryClient = useQueryClient()

// A visit without a dental consultation answers 404; that is just an empty form.
const { data, isLoading: queryLoading } = useQuery(
  computed(() => ({
    ...withNoRecordAsNull(saBaiAPIEndpointsDentalGetByVisitGetEndpointQueryOptions(
      { path: { visitId: props.visitId } },
      apiConfig,
    )),
    enabled: !!props.visitId,
    retry: false,
  })),
)

// Only the first load replaces the form with the spinner and loads the record into it. A refetch with no
// data (a failed lookup) turns isLoading on again; reacting to that would remount the form and reset what
// was typed (see useFirstLoad). Later changes to the record itself still reload the form.
const isLoading = useFirstLoad(queryLoading, () => props.visitId)

const save = useMutation(
  saBaiAPIEndpointsDentalUpsertByVisitPutEndpointMutationOptions(apiConfig),
)
const isSaving = save.isPending

watch(
  [data, isLoading, () => props.visitId],
  () => {
    if (isLoading.value) return
    reset(toFormValues(data.value))
  },
  { immediate: true, flush: 'post' },
)

const onSubmit = (values: DentalFormValues) => {
  save.mutate(
    { path: { visitId: props.visitId }, body: toRequest(values) },
    {
      onSuccess: (saved) => {
        queryClient.setQueryData(
          saBaiAPIEndpointsDentalGetByVisitGetEndpointQueryKey({
            path: { visitId: props.visitId },
          }),
          saved,
        )
        reset(toFormValues(saved as Response))
        toast.success('Dental consultation saved.')
      },
      onError: (error) =>
        toast.error(
          // 409: someone else created this visit's record first. The PUT is an upsert, so
          // saving again updates it, keeping what was typed here.
          getApiErrorStatus(error) === 409
            ? 'Someone else saved a dental record for this visit. Saving again will overwrite it with this form.'
            : getApiErrorMessage(error, 'Failed to save dental consultation.'),
        ),
    },
  )
}

const tabs = SECTIONS.filter((s) => s.tab)
</script>

<template>
  <LoadingSpinner v-if="isLoading" message="Loading dental consultation" />
  <FormProvider v-else v-bind="methods">
    <form aria-label="Dental consultation" @submit="handleSubmit(onSubmit)($event)">
      <nav
        aria-label="Dental consultation sections"
        class="sticky top-0 z-10 -mx-1 mb-4 flex gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50 px-1"
      >
        <a
          v-for="section in tabs"
          :key="section.id"
          :href="`#${section.id}`"
          class="whitespace-nowrap border-b-2 border-transparent px-3 py-2 text-sm text-slate-600 hover:border-indigo-900 hover:text-indigo-900"
        >{{ section.tab }}</a>
      </nav>
      <div class="space-y-4">
        <Card :index="0">
          <div class="grid grid-cols-1 gap-4 md:grid-cols-3">
            <ChipGroup
              name="previousDentalVisit"
              label="Previous dental visit"
              :options="YES_NO_UNKNOWN"
            />
            <ChipGroup
              name="previousDentalTreatment"
              label="Previous dental treatment"
              :options="YES_NO_UNKNOWN"
            />
            <ChipGroup
              v-for="q in HISTORY_YES_NO"
              :key="q.name"
              :name="q.name"
              :label="q.label"
              :options="YES_NO"
            />
            <ChipGroup
              name="brushingFrequency"
              :label="BRUSHING_FREQUENCY_LABEL"
              :options="BRUSHING_FREQUENCY"
            />
            <ChipGroup
              name="fluorideToothpaste"
              label="Fluoride toothpaste"
              :options="YES_NO_UNKNOWN"
            />
            <ChipGroup
              name="sugarConsumption"
              label="Sugar consumption"
              :options="SUGAR_CONSUMPTION"
            />
          </div>
          <div class="mt-4">
            <TextField
              name="otherDentalHistory"
              label="Other dental history (optional)"
              placeholder="e.g. braces, previous filling..."
            />
          </div>
        </Card>

        <Card :index="1">
          <TextField
            name="chiefComplaint"
            placeholder="What brings the patient to the dental station?"
          />
        </Card>

        <Card :index="2">
          <MouthPhotoSection
            :patientId="patientId"
            :savedFileId="data?.imageFileId ?? ''"
          />
        </Card>

        <Card :index="3">
          <DentalAttachments
            :patientId="patientId"
            :visitId="visitId"
            :isSaved="!!data"
          />
        </Card>

        <Card :index="4">
          <h3 class="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
            A. Extraoral examination
          </h3>
          <div class="grid grid-cols-1 gap-4 md:grid-cols-3">
            <SelectField v-for="q in EXTRAORAL_EXAM" :key="q.name" v-bind="q" />
          </div>
          <h3 class="mb-2 mt-5 text-xs font-bold uppercase tracking-wide text-slate-500">
            B. Intraoral examination
          </h3>
          <div class="grid grid-cols-1 gap-4 md:grid-cols-3">
            <SelectField v-for="q in INTRAORAL_EXAM" :key="q.name" v-bind="q" />
          </div>
        </Card>

        <Card :index="5">
          <DiagnosisList />
        </Card>

        <Card :index="6">
          <div class="divide-y divide-slate-100">
            <div
              v-for="{ key, label } in TREATMENTS"
              :key="key"
              class="grid grid-cols-1 items-center gap-2 py-2 md:grid-cols-[5rem_10rem_1fr_1fr_1fr]"
            >
              <span class="text-sm font-semibold text-slate-800">{{ label }}</span>
              <ChipGroup :name="`${key}Done`" :label="undefined" :options="TREATMENT_STATUS" />
              <TextField :name="`${key}Date`" type="date" :placeholder="`${label} date`" />
              <TextField :name="`${key}Operator`" :placeholder="`${label} operator`" />
              <TextField :name="`${key}ToothNumbers`" :placeholder="`${label} tooth no.`" />
            </div>
          </div>
        </Card>

        <Card :index="7">
          <DentalReferrals :visitId="visitId" :dentalConsultId="data?.id" />
        </Card>

        <Card :index="8">
          <textarea
            aria-label="Remarks"
            rows="3"
            placeholder="Additional notes..."
            :class="inputClass"
            v-bind="register('remarks')"
          />
        </Card>
      </div>
      <div class="mt-6 flex items-center justify-between gap-4">
        <button
          type="button"
          class="rounded-md border border-indigo-900 px-4 py-2 text-sm text-indigo-900 hover:bg-indigo-50"
          @click="reset(toFormValues(data))"
        >
          Reset Form
        </button>
        <div class="w-full md:w-56">
          <Button
            type="submit"
            title="Save Dental Consultation"
            colour="emerald"
            variant="filled"
            :loading="isSaving"
          />
        </div>
      </div>
    </form>
  </FormProvider>
</template>
