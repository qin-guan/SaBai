<script setup lang="ts">
import { REFERRAL_VIEWS, type ReferralView } from './referralViewToggle'

/** Switches the referrals page between the flat list and the bus run view. */
defineProps<{
  view: ReferralView
  onChange: (view: ReferralView) => void
}>()
</script>

<template>
  <div
    role="group"
    aria-label="Referral view"
    class="inline-flex rounded-lg border border-slate-300 bg-white p-1"
  >
    <button
      v-for="option in REFERRAL_VIEWS"
      :key="option.value"
      type="button"
      :aria-pressed="view === option.value"
      :class="[
        'rounded-md px-3 py-1.5 text-sm font-medium transition',
        view === option.value
          ? 'bg-indigo-600 text-white'
          : 'text-slate-700 hover:bg-slate-100',
      ]"
      @click="onChange(option.value)"
    >{{ option.label }}</button>
  </div>
</template>
