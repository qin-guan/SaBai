<script setup lang="ts">
import PageHeader from '~/classic/components/PageHeader.vue'
import BroadcastHistoryTable from '~/classic/components/notifications/BroadcastHistoryTable.vue'
import ComposeBroadcastForm from '~/classic/components/notifications/ComposeBroadcastForm.vue'
import { paths } from '~/classic/utils/paths'

definePageMeta({ layout: 'classic' })
</script>

<template>
  <div class="min-h-screen bg-slate-50 p-4 md:p-8">
    <div class="max-w-5xl">
      <PageHeader
        :breadcrumbs="[{ label: 'Home', href: paths.home() }, { label: 'Notifications' }]"
        title="Notifications"
        description="Send a broadcast to everyone signed in, and see past broadcasts."
      />
      <section aria-labelledby="compose-heading" class="mb-8">
        <h2 id="compose-heading" class="mb-4 text-xl font-semibold text-slate-900">New broadcast</h2>
        <div class="rounded-xl border border-slate-200 bg-white p-4 shadow md:p-6">
          <ComposeBroadcastForm />
        </div>
      </section>
      <section aria-labelledby="history-heading">
        <h2 id="history-heading" class="mb-4 text-xl font-semibold text-slate-900">History</h2>
        <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow">
          <BroadcastHistoryTable />
        </div>
      </section>
    </div>
  </div>
</template>
