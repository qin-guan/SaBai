<script lang="ts">
import type { SaBaiAPIEndpointsReferralsGetResponse } from '@sabai/sdk/types'

/** The fields of a fetched referral this section shows, plus the display code. */
export type ReferralOverview = Pick<
  SaBaiAPIEndpointsReferralsGetResponse,
  | 'patientId'
  | 'patientName'
  | 'hasPhoto'
  | 'patientDateOfBirth'
  | 'patientGender'
  | 'patientContactNo'
  | 'patientHasPoorCard'
  | 'patientHasBS2Card'
  | 'patientHasSabaiCard'
  | 'villageCode'
  | 'villageColorHex'
  | 'referredFor'
  | 'referralSummary'
  | 'referralNotes'
  | 'kind'
  | 'priority'
  | 'recommendedFacility'
> & {
  /** The patient's display code (village code + number); not part of the referral. */
  patientCode: string
}

/** Cards a patient can hold, in display order. */
const CARDS = [
  { label: 'POOR', field: 'patientHasPoorCard' },
  { label: 'BS2', field: 'patientHasBS2Card' },
  { label: 'Sabai Card', field: 'patientHasSabaiCard' },
] as const satisfies readonly {
  label: string
  field: keyof ReferralOverview
}[]
</script>

<script setup lang="ts">
import { computed } from 'vue'
import { TextNodes } from '~/classic/components/scanFace/textNodes'
import PatientPhoto from '~/classic/components/PatientPhoto.vue'
import DetailRow from '~/classic/components/referrals/DetailRow.vue'
import { REFERRAL_PRIORITY_LABELS } from '~/classic/lib/constants/referralPriorities'
import ReferralKindBadge from '~/classic/components/referrals/ReferralKindBadge.vue'
import { calculateAge, formatPatientNameWithId } from '~/classic/lib/utils/patient'

/**
 * Read-only summary of the patient and why they were referred. First section
 * of the referral details accordion.
 */
const props = defineProps<{ referral: ReferralOverview }>()

const cards = computed(() => CARDS.filter((card) => props.referral[card.field]))
const ageYears = computed(() => calculateAge(props.referral.patientDateOfBirth))
const genderLabel = computed(() =>
  props.referral.patientGender === 'male' ? 'Male' : 'Female',
)
</script>

<template>
  <div class="flex items-center gap-4 border-b border-slate-100 py-6">
    <PatientPhoto
      :patientId="referral.patientId"
      :hasPhoto="referral.hasPhoto"
      className="h-20 w-20 rounded-lg border border-slate-200 object-cover"
    />
    <div>
      <p class="text-lg font-semibold text-slate-900">{{
        formatPatientNameWithId(referral.patientCode, referral.patientName)
      }}</p>
      <p class="inline-flex items-center gap-2 text-sm text-slate-600">
        <span
          class="h-3 w-3 rounded-full"
          :style="{ backgroundColor: referral.villageColorHex }"
          :title="referral.villageCode"
        />{{ referral.patientCode }}
      </p>
      <p class="mt-1 text-sm text-slate-600"><TextNodes :parts="[String(ageYears), ' yrs • ', genderLabel]" /></p>
    </div>
  </div>

  <dl class="divide-y divide-slate-100">
    <DetailRow label="Gender">{{ genderLabel }}</DetailRow>
    <DetailRow label="Age"><TextNodes :parts="[String(ageYears), ' years']" /></DetailRow>
    <DetailRow label="Date of Birth">{{
      new Date(referral.patientDateOfBirth).toLocaleDateString()
    }}</DetailRow>
    <DetailRow label="Phone Number"><template v-if="referral.patientContactNo">{{ referral.patientContactNo }}</template><span v-else class="text-slate-500">Not recorded</span></DetailRow>
    <DetailRow label="Cards">
      <ul v-if="cards.length > 0" class="flex flex-wrap gap-2">
        <li
          v-for="card in cards"
          :key="card.label"
          class="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200"
        >{{ card.label }}</li>
      </ul>
      <span v-else class="text-slate-500">No cards</span>
    </DetailRow>
    <DetailRow label="Referral Type"><ReferralKindBadge :kind="referral.kind" /><TextNodes :parts="[' ', referral.referredFor]" /></DetailRow>
    <DetailRow v-if="referral.priority" label="Priority">{{ REFERRAL_PRIORITY_LABELS[referral.priority] }}</DetailRow>
    <DetailRow v-if="referral.recommendedFacility" label="Recommended Facility">
      <p class="wrap-break-word">{{ referral.recommendedFacility }}</p>
    </DetailRow>
    <DetailRow label="Referral Summary">
      <p v-if="referral.referralSummary" class="wrap-break-word">{{ referral.referralSummary }}</p>
      <span v-else class="text-slate-500">No summary entered</span>
    </DetailRow>
    <DetailRow label="Referral Notes">
      <p v-if="referral.referralNotes" class="whitespace-pre-wrap">{{ referral.referralNotes }}</p>
      <span v-else class="text-slate-500">No notes entered</span>
    </DetailRow>
  </dl>
</template>
