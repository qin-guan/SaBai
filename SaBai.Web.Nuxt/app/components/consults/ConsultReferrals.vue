<script setup lang="ts">
import { Badge } from '@/components/ui/badge'
import { REFERRAL_WORK_ROLES } from '~/offline/mutations/referrals'
import { REFERRAL_STATE_LABELS, consultReferralRows, referralStateBadgeClass } from '~/utils/referral'

/**
 * Read-only referrals of a saved consult: what it was for, where it stands
 * (state), the summary and notes. Staff who may read referrals get the live
 * list from the cached per-consult query (the same one the referral mutations
 * keep up to date, so it also works offline). For everyone else, and while the
 * list is not loaded, the referral fields stored on the consult itself are shown.
 */
const props = defineProps<{
  consultId: string
  referredFor?: string | null
  referralSummary?: string | null
  referralNotes?: string | null
}>()

const { user } = useCurrentUser()
const canRead = computed(() => !!user.value?.roles.some(r => REFERRAL_WORK_ROLES.includes(r)))
const { data } = useReferralsByConsult(() => props.consultId, { enabled: canRead })

const rows = computed(() => consultReferralRows(props, data.value))
</script>

<template>
  <div v-for="row in rows" :key="row.id" class="border border-band-border bg-accent/30 p-2 text-foreground" data-testid="consult-referral">
    <div class="flex flex-wrap items-center gap-1.5">
      <p class="text-xs font-semibold text-chrome">
        Referred for: {{ row.referredFor }}
      </p>
      <Badge v-if="row.stateKey" variant="outline" :class="referralStateBadgeClass(row.stateKey)">
        {{ REFERRAL_STATE_LABELS[row.stateKey] }}
      </Badge>
    </div>
    <p v-if="row.summary" class="mt-0.5 text-xs font-semibold break-words">
      {{ row.summary }}
    </p>
    <p v-if="row.notes" class="mt-0.5 text-xs text-muted-foreground whitespace-pre-wrap break-words">
      {{ row.notes }}
    </p>
  </div>
</template>
