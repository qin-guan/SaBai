<script setup lang="ts">
import {
  MdOutlineDirectionsBus,
  MdOutlineHandshake,
  MdOutlineLocationOn,
} from '~/classic/icons'
import PageHeader from '~/classic/components/PageHeader.vue'
import { paths } from '~/classic/utils/paths'

definePageMeta({ layout: 'classic' })

const settingsItems = [
  {
    name: 'Village Codes',
    href: paths.settingsVillageCodes(),
    icon: MdOutlineLocationOn,
    description: 'Manage village codes.',
  },
  {
    name: 'Referral Partners',
    href: paths.settingsReferralPartners(),
    icon: MdOutlineHandshake,
    description: 'Manage referral partners.',
  },
  {
    name: 'Referral Runs',
    href: paths.settingsReferralRuns(),
    icon: MdOutlineDirectionsBus,
    description: 'Manage run dates and times for referred patients.',
  },
]
</script>

<template>
  <div class="min-h-screen bg-slate-50 p-8">
    <div class="max-w-5xl">
      <PageHeader
        :breadcrumbs="[{ label: 'Home', href: paths.home() }, { label: 'Settings' }]"
        title="Settings"
        description="Manage configuration for this clinic deployment."
      />
      <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        <div
          v-for="item in settingsItems"
          :key="item.name"
          class="relative p-6 bg-white rounded-xl border border-slate-200 shadow-sm hover:border-indigo-300 hover:shadow-md has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-indigo-500 transition"
        >
          <h2 class="flex items-center gap-2 text-lg font-semibold text-slate-900">
            <component :is="item.icon" aria-hidden="true" class="h-6 w-6 text-indigo-800" />
            <NuxtLink
              :to="item.href"
              class="after:absolute after:inset-0 focus:outline-none"
            >
              {{ item.name }}
            </NuxtLink>
          </h2>
          <p class="mt-1 text-sm text-slate-600">{{ item.description }}</p>
        </div>
      </div>
    </div>
  </div>
</template>
