<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import toast from '~/classic/lib/toast'
import { HiOutlinePencilSquare, HiOutlinePlus } from '~/classic/icons'
import {
  saBaiAPIEndpointsDentalReferralsListGetEndpointQueryKey,
  saBaiAPIEndpointsDentalReferralsListGetEndpointQueryOptions,
  saBaiAPIEndpointsReferralsCreatePostEndpointMutationOptions,
  saBaiAPIEndpointsReferralsGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsListGetEndpointQueryKey,
  saBaiAPIEndpointsReferralsUpdateDetailsPatchEndpointMutationOptions,
} from '#classic/sdk-hooks'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import { REFERRAL_PRIORITY_LABELS } from '~/classic/lib/constants/referralPriorities'
import ReferralEditor from './DentalReferralEditor.vue'
import {
  EMPTY_DRAFT,
  draftFromReferral,
  referredForText,
  type Draft,
} from './dentalReferrals'

/**
 * The referrals made from a visit's dental consultation: the same referrals the
 * referrals page lists, with kind Dental. They hang off the saved consultation
 * (`dentalConsultId`), so until it is saved the card says so and adding is off.
 * Each is edited through `PATCH /referrals/{id}/details`, which replaces the
 * reason, notes, priority and facility as a unit.
 */
const props = defineProps<{
  visitId: string
  /** Id of this visit's saved dental consultation; undefined until it is saved. */
  dentalConsultId: string | undefined
}>()

const isSaved = computed(() => !!props.dentalConsultId)
const queryClient = useQueryClient()
// `new` for the add editor, a referral id for that referral's editor.
const editing = ref<string | null>(null)

const {
  data: referrals,
  isLoading,
  isError,
} = useQuery(
  computed(() => ({
    ...saBaiAPIEndpointsDentalReferralsListGetEndpointQueryOptions(
      { path: { visitId: props.visitId } },
      apiConfig,
    ),
    enabled: isSaved.value,
    refetchOnMount: 'always' as const,
  })),
)

const refresh = (referralId?: string) =>
  Promise.all([
    queryClient.invalidateQueries({
      queryKey: saBaiAPIEndpointsDentalReferralsListGetEndpointQueryKey({
        path: { visitId: props.visitId },
      }),
    }),
    queryClient.invalidateQueries({
      queryKey: saBaiAPIEndpointsReferralsListGetEndpointQueryKey(),
    }),
    referralId
      ? queryClient.invalidateQueries({
          queryKey: saBaiAPIEndpointsReferralsGetEndpointQueryKey({
            path: { id: referralId },
          }),
        })
      : undefined,
  ])

const create = useMutation({
  ...saBaiAPIEndpointsReferralsCreatePostEndpointMutationOptions(apiConfig),
  onSuccess: async () => {
    await refresh()
    editing.value = null
    toast.success('Dental referral added')
  },
  onError: (error) =>
    toast.error(getApiErrorMessage(error, 'Failed to add dental referral')),
})
const isCreating = create.isPending

const update = useMutation({
  ...saBaiAPIEndpointsReferralsUpdateDetailsPatchEndpointMutationOptions(
    apiConfig,
  ),
  onSuccess: async (_saved, { path }) => {
    await refresh(path.id)
    editing.value = null
    toast.success('Dental referral saved')
  },
  onError: (error) =>
    toast.error(getApiErrorMessage(error, 'Failed to save dental referral')),
})
const isUpdating = update.isPending

// The API clears an optional field that is left out, so send every field.
const toDetails = (draft: Draft) => ({
  referredFor: referredForText(draft),
  referralNotes: draft.notes.trim() || null,
  priority: draft.priority || null,
  recommendedFacility: draft.facility.trim() || null,
})
</script>

<template>
  <div class="flex flex-col gap-3">
    <p class="text-sm text-slate-500">
      Referrals for further dental care. They also appear on the referrals
      page.
    </p>

    <p
      v-if="!isSaved"
      role="status"
      class="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"
    >
      Save this dental consultation before adding referrals. They are linked
      to the saved consultation.
    </p>

    <template v-if="isSaved">
      <LoadingSpinner v-if="isLoading" message="Loading referrals..." />
      <p v-else-if="isError" class="text-sm text-red-700">
        Could not load dental referrals.
      </p>
      <ul v-else-if="referrals?.length" class="divide-y divide-slate-100">
        <template v-for="referral in referrals" :key="referral.id">
          <li v-if="editing === referral.id" class="py-3">
            <ReferralEditor
              :initial="draftFromReferral(referral)"
              submitLabel="Save Referral"
              :isSaving="isUpdating"
              :onSubmit="
                (draft: Draft) =>
                  update.mutate({
                    path: { id: referral.id },
                    body: toDetails(draft),
                  })
              "
              :onCancel="() => (editing = null)"
            />
          </li>
          <li
            v-else
            class="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
          >
            <div class="min-w-0 space-y-0.5 text-sm">
              <p class="font-medium text-slate-900">{{ referral.referredFor }}<span
                  v-if="referral.priority"
                  class="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700"
                >{{ REFERRAL_PRIORITY_LABELS[referral.priority] }}</span></p>
              <p v-if="referral.referralNotes" class="wrap-break-word text-slate-600">{{ referral.referralNotes }}</p>
              <p v-if="referral.recommendedFacility" class="text-slate-500">Recommended facility: {{ referral.recommendedFacility }}</p>
            </div>
            <button
              type="button"
              :aria-label="`Edit referral for ${referral.referredFor}`"
              class="inline-flex shrink-0 items-center gap-1 self-start rounded p-1 text-sm text-indigo-700 transition hover:bg-indigo-50"
              @click="editing = referral.id"
            >
              <HiOutlinePencilSquare class="h-4 w-4" />
              Edit
            </button>
          </li>
        </template>
      </ul>
      <p v-else class="text-sm text-slate-500">
        No referrals for this consultation.
      </p>
    </template>

    <ReferralEditor
      v-if="editing === 'new' && isSaved"
      :initial="EMPTY_DRAFT"
      submitLabel="Save Referral"
      :isSaving="isCreating"
      :onSubmit="
        (draft: Draft) =>
          create.mutate({
            body: {
              dentalConsultId,
              ...toDetails(draft),
            },
          })
      "
      :onCancel="() => (editing = null)"
    />

    <Button
      colour="emerald"
      title="Add Referral"
      :disabled="!isSaved || editing === 'new'"
      :onClick="() => (editing = 'new')"
      className="self-start"
    >
      <template #icon><HiOutlinePlus class="h-5 w-5" /></template>
    </Button>
  </div>
</template>
