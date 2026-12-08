<script setup lang="ts">
import { computed, ref } from 'vue'
import toast from '~/classic/lib/toast'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { HiOutlineEye } from '~/classic/icons'
import {
  saBaiAPIEndpointsReferralsGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsGetEndpointQueryOptions,
  saBaiAPIEndpointsReferralsListGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsUpdateOutcomePatchEndpointMutationOptions,
} from '#classic/sdk-hooks'
import PageHeader from '~/classic/components/PageHeader.vue'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import AccordionSection from '~/classic/components/interactive/AccordionSection.vue'
import DetailRow from '~/classic/components/referrals/DetailRow.vue'
import ReferralOverviewSection from '~/classic/components/referrals/ReferralOverviewSection.vue'
import ReferralBoothSection from '~/classic/components/referrals/ReferralBoothSection.vue'
import ReferralPartySection from '~/classic/components/referrals/ReferralPartySection.vue'
import ReferralMoneySection from '~/classic/components/referrals/ReferralMoneySection.vue'
import ReferralsLayout from '~/classic/components/referrals/ReferralsLayout.vue'
import PatientDocuments from '~/classic/components/patient-documents/PatientDocuments.vue'
import ReferralStateDropdown from '~/classic/components/referrals/ReferralStateDropdown.vue'
import ReferralPdfButton from '~/classic/components/referrals/ReferralPdfButton.vue'
import ReferralRunDropdown from '~/classic/components/referrals/ReferralRunDropdown.vue'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import { usePatientDisplayId } from '~/classic/lib/context/PatientsContext'
import { formatVisitDate } from '~/classic/lib/utils/visit'
import { paths } from '~/classic/utils/paths'

definePageMeta({ layout: 'classic' })

const route = useRoute()
const referralId = computed(() => {
  const id = (route.params as { id?: string | string[] }).id
  return typeof id === 'string' ? id : ''
})

const {
  data: referral,
  isLoading,
  isError,
} = useQuery(
  computed(() => ({
    ...saBaiAPIEndpointsReferralsGetEndpointQueryOptions(
      { path: { id: referralId.value } },
      apiConfig,
    ),
    enabled: !!referralId.value,
  })),
)

const queryClient = useQueryClient()
const isEditing = ref(false)
const outcomeDraft = ref('')
const patientDisplayId = usePatientDisplayId(() => referral.value?.patientId)

const { mutate: saveOutcome, isPending: isSavingOutcome } = useMutation({
  ...saBaiAPIEndpointsReferralsUpdateOutcomePatchEndpointMutationOptions(
    apiConfig,
  ),
  onSuccess: async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: saBaiAPIEndpointsReferralsGetEndpointQueryKey({
          path: { id: referralId.value },
        }),
      }),
      queryClient.invalidateQueries({
        queryKey: saBaiAPIEndpointsReferralsListGetEndpointQueryKey(),
      }),
    ])
    isEditing.value = false
    toast.success('Referral outcome saved')
  },
  onError: (error) =>
    toast.error(getApiErrorMessage(error, 'Failed to save referral outcome')),
})

const patientCode = computed(
  () => patientDisplayId.value ?? referral.value?.villageCode ?? '',
)

const startEditing = () => {
  outcomeDraft.value = referral.value?.referralOutcome ?? ''
  isEditing.value = true
}

/**
 * React keeps a controlled `<textarea>` on its value and mirrors it in the
 * default value (the element's text), without a `value` attribute; Vue's
 * `:value` would add that attribute.
 */
const syncOutcomeTextArea = (
  element: HTMLTextAreaElement | null,
  value: string,
) => {
  if (!element) return
  if (element.value !== value) element.value = value
  if (element.defaultValue !== value) element.defaultValue = value
}

const submitOutcome = () => {
  if (!referral.value) return
  saveOutcome({
    path: { id: referral.value.id },
    body: { referralOutcome: outcomeDraft.value.trim() },
  })
}
</script>

<template>
  <ReferralsLayout>
    <LoadingSpinner
      v-if="isLoading"
      message="Loading referral..."
      className="p-12"
    />
    <div v-else-if="isError" class="p-8 text-center font-semibold text-red-500">
      An error has occurred!
    </div>
    <div v-else-if="!referral" class="p-8 text-center font-semibold text-red-500">
      Referral not found
    </div>
    <div v-else class="min-h-screen flex-1 p-4 sm:p-6">
      <PageHeader
        :breadcrumbs="[
          { label: 'Home', href: paths.home() },
          { label: 'Referrals', href: paths.referrals() },
          { label: 'Referral Details' },
        ]"
        title="Referral Details"
        description="Viewing Referral Details"
      >
        <template #actions>
          <!-- One equal-width column, like the PatientDocuments buttons it holds. -->
          <div class="flex w-full flex-col gap-2 sm:w-auto">
            <ReferralPdfButton :referralId="referral.id" />
            <PatientDocuments :patientId="referral.patientId" showTakePhoto />
          </div>
        </template>
      </PageHeader>

      <div class="mb-4 divide-y divide-slate-300 overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm">
        <AccordionSection title="Patient Details" defaultOpen>
          <ReferralOverviewSection :referral="{ ...referral, patientCode }" />
        </AccordionSection>
        <AccordionSection title="Referral Booth">
          <ReferralBoothSection :key="referral.id" :referral="referral" />
        </AccordionSection>
        <AccordionSection title="Referral Party">
          <ReferralPartySection :key="referral.id" :referral="referral" />
        </AccordionSection>
        <AccordionSection title="Money">
          <ReferralMoneySection :key="referral.id" :referral="referral" />
        </AccordionSection>
      </div>

      <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <dl class="divide-y divide-slate-100 px-6">
          <DetailRow label="Referral Status">
            <div class="max-w-xs">
              <ReferralStateDropdown
                :referralId="referral.id"
                :referralState="referral.referralState"
              />
            </div>
          </DetailRow>
          <DetailRow label="Bus Run">
            <div class="max-w-xs">
              <ReferralRunDropdown
                :referralId="referral.id"
                :referralRunId="referral.referralRunId"
              />
            </div>
          </DetailRow>
          <DetailRow label="Referral Date">{{ formatVisitDate(referral.createdAt) }}</DetailRow>
          <DetailRow v-if="referral.kind === 'Dental'" label="Dental Consult Date">{{ formatVisitDate(referral.consultDate) }}</DetailRow>
          <DetailRow label="Referral Outcome">
            <div v-if="isEditing" class="space-y-2">
              <label for="referral-outcome" class="sr-only">
                Referral outcome
              </label>
              <textarea
                id="referral-outcome"
                :ref="(element) => syncOutcomeTextArea(element as HTMLTextAreaElement | null, outcomeDraft)"
                rows="4"
                placeholder="Enter referral outcome here..."
                class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-400"
                @input="outcomeDraft = ($event.target as HTMLTextAreaElement).value"
              />
              <div class="flex gap-2">
                <Button
                  title="Save"
                  colour="emerald"
                  :loading="isSavingOutcome"
                  :onClick="submitOutcome"
                />
                <Button
                  title="Cancel"
                  colour="red"
                  :disabled="isSavingOutcome"
                  :onClick="() => (isEditing = false)"
                />
              </div>
            </div>
            <div v-else class="flex items-start justify-between gap-4">
              <p class="whitespace-pre-wrap"><template v-if="referral.referralOutcome">{{ referral.referralOutcome }}</template><span v-else class="text-slate-500">No outcome recorded</span></p>
              <Button
                title="Edit outcome"
                colour="indigo"
                :onClick="startEditing"
                className="shrink-0"
              />
            </div>
          </DetailRow>
          <DetailRow label="Consultation">
            <div class="flex flex-wrap gap-2">
              <NuxtLink
                v-if="referral.kind === 'Dental'"
                :to="paths.dentalDetail(referral.patientId)"
                class="inline-flex items-center gap-2 rounded-lg border border-indigo-600 px-3 py-2 text-sm text-indigo-600 transition hover:bg-indigo-50"
              >
                <HiOutlineEye class="h-5 w-5" />
                Go to dental consultation
              </NuxtLink>
              <NuxtLink
                :to="paths.consultsDetail(referral.patientId)"
                class="inline-flex items-center gap-2 rounded-lg border border-indigo-600 px-3 py-2 text-sm text-indigo-600 transition hover:bg-indigo-50"
              >
                <HiOutlineEye class="h-5 w-5" />
                Go to patient's consults
              </NuxtLink>
            </div>
          </DetailRow>
        </dl>
      </div>
    </div>
  </ReferralsLayout>
</template>
