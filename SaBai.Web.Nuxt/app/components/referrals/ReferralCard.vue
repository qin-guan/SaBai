<script setup lang="ts">
import { PhBus, PhCalendarBlank, PhCurrencyCircleDollar, PhUser } from '@phosphor-icons/vue'
import { Badge } from '@/components/ui/badge'
import {
  isDentalReferral,
  REFERRAL_PRIORITY_LABELS,
  referralPriorityBadgeClass,
  type ReferralListItem,
} from '@/utils/referral'
import { formatBillAmount, hasReferralBill } from '@/utils/referralBills'
import { referralRunLabel } from '@/utils/referralRun'

/**
 * One referral on the referrals board. The whole card opens the referral (the
 * name's link stretches over it); the tags, status and PDF sit above the link
 * and act on their own. Changing the status patches the cached list at once,
 * which moves the card to its new lane.
 */
const props = defineProps<{
  referral: ReferralListItem
  /** Name of the PN on the referral's run, when one is assigned. */
  memberOnRunName?: string
}>()

const selectedTags = defineModel<string[]>('selectedTags', { default: () => [] })

const r = computed(() => props.referral)

const shortDate = (date: string) => {
  const d = new Date(date)
  return d.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  })
}

/** Urgent and early referrals get a coloured edge so they stand out in a long lane. */
const priorityEdge = computed(() => {
  switch (r.value.priority) {
    case 'Urgent': return 'border-l-destructive'
    case 'Early': return 'border-l-warning'
    default: return 'border-l-border'
  }
})
</script>

<template>
  <article
    class="group relative flex flex-col gap-2 border border-l-[3px] bg-card p-2.5 shadow-xs hover:border-primary/50 has-[a.card-link:focus-visible]:ring-2 has-[a.card-link:focus-visible]:ring-ring"
    :class="priorityEdge"
  >
    <div class="flex items-start gap-2.5">
      <span class="flex size-10 shrink-0 overflow-hidden [&>*]:size-full!">
        <PatientPhoto :patient-id="r.patientId" :has-photo="r.hasPhoto" :size="40" alt="" />
      </span>
      <div class="min-w-0 flex-1">
        <NuxtLink
          :to="paths.referralsDetail(r.id)"
          :data-referral-id="r.id"
          class="card-link block truncate text-sm font-semibold group-hover:text-primary after:absolute after:inset-0 focus-visible:outline-none touch:text-base"
        >
          <span class="sr-only">Open referral for</span>
          {{ r.patientName }}
        </NuxtLink>
        <p class="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <PatientCode :village-code="r.villageCode" :village-color-hex="r.villageColorHex" :id="r.patientId" :display-id="r.patientDisplayId ?? r.villageCode" />
          <span class="inline-flex items-center gap-1 tabular-nums">
            <PhCalendarBlank class="size-3" aria-hidden="true" />
            <span class="sr-only">Referred</span>
            {{ shortDate(r.createdAt) }}
          </span>
        </p>
      </div>
    </div>

    <div class="min-w-0 text-xs touch:text-sm">
      <p class="flex flex-wrap items-center gap-x-1.5 gap-y-1 font-bold text-chrome">
        <Badge v-if="isDentalReferral(r)" variant="outline" class="border-primary/40 text-primary">
          Dental
        </Badge>
        <Badge v-if="r.priority" variant="outline" :class="referralPriorityBadgeClass(r.priority)">
          {{ REFERRAL_PRIORITY_LABELS[r.priority] ?? r.priority }}
        </Badge>
        <span class="break-words">{{ r.referredFor }}</span>
      </p>
      <p v-if="r.recommendedFacility" class="mt-0.5 break-words">
        <span class="font-semibold text-muted-foreground">Facility:</span> {{ r.recommendedFacility }}
      </p>
      <p v-if="r.referralSummary" class="mt-0.5 line-clamp-2 break-words">
        {{ r.referralSummary }}
      </p>
      <p v-if="r.referralOutcome" class="mt-0.5 line-clamp-2 break-words text-success">
        <span class="font-semibold">Outcome:</span> {{ r.referralOutcome }}
      </p>
      <p v-else-if="r.referralNotes" class="mt-0.5 line-clamp-2 break-words text-muted-foreground">
        {{ r.referralNotes }}
      </p>
    </div>

    <ul
      v-if="referralRunLabel(r) || r.memberOnRunId || hasReferralBill(r)"
      class="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground"
    >
      <li v-if="referralRunLabel(r)" class="inline-flex items-center gap-1">
        <PhBus class="size-3.5" aria-hidden="true" />
        <span class="sr-only">Scheduled run:</span>
        <span class="font-medium text-foreground tabular-nums">{{ referralRunLabel(r) }}</span>
      </li>
      <li v-if="r.memberOnRunId" class="inline-flex items-center gap-1">
        <PhUser class="size-3.5" aria-hidden="true" />
        <span class="sr-only">PN on the run:</span>
        <span class="font-medium text-foreground">{{ memberOnRunName ?? 'PN assigned' }}</span>
      </li>
      <li v-if="hasReferralBill(r)" class="inline-flex items-center gap-1">
        <PhCurrencyCircleDollar class="size-3.5" aria-hidden="true" />
        <span class="sr-only">Paid:</span>
        <span class="font-medium text-foreground tabular-nums">{{ formatBillAmount(r.amountPaidUsd, r.amountPaidRiels) }}</span>
      </li>
    </ul>

    <div v-if="r.tags?.length" class="relative z-[1] w-fit max-w-full">
      <PatientTagBadges v-model:selected-tags="selectedTags" :tags="r.tags" :max-visible="4" />
    </div>

    <div class="relative z-[1] flex items-center gap-1.5">
      <ReferralStateDropdown
        :model-value="r.referralState"
        :referral-id="r.id"
        :patient-name="r.patientName"
        :label="`Status for ${r.patientName}`"
        class="min-w-0! flex-1 sm:w-auto"
      />
      <ReferralPdfLink :referral-id="r.id" :patient-name="r.patientName" variant="ghost" size="sm" label="PDF" />
    </div>
  </article>
</template>
