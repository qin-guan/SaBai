<script lang="ts">
import type { SaBaiAPIEndpointsBroadcastsListGetResponse } from '@sabai/sdk/types'

type BroadcastRow = SaBaiAPIEndpointsBroadcastsListGetResponse

function senderLabel(broadcast: BroadcastRow) {
  return broadcast.createdBy ?? 'Unknown'
}
</script>

<script setup lang="ts">
import { createTextVNode, type FunctionalComponent } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { saBaiAPIEndpointsBroadcastsListGetEndpointQueryOptions } from '#classic/sdk-hooks'
import { apiConfig } from '~/classic/lib/api/config'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import TableHeader from '~/classic/components/TableHeader.vue'
import TableRow from '~/classic/components/TableRow.vue'
import TableCell from '~/classic/components/TableCell.vue'
import SeverityPill from '~/classic/components/notifications/SeverityPill.vue'
import ExpandableText from '~/classic/components/notifications/ExpandableText.vue'
import { formatVisitDate } from '~/classic/lib/utils/visit'

// Renders each part as its own text node, as React does for `text {value}`.
const Texts: FunctionalComponent<{ parts: (string | number | null | undefined)[] }> = (props) =>
  props.parts.filter((part) => part != null && part !== '').map((part) => createTextVNode(String(part)))
Texts.props = ['parts']

// The API returns the newest broadcasts first.
const {
  data: broadcasts,
  isLoading,
  isError,
} = useQuery(saBaiAPIEndpointsBroadcastsListGetEndpointQueryOptions(undefined, apiConfig))
</script>

<template>
  <!-- A failed background refetch keeps the cached rows, so only show the error
       when there is nothing to display. -->
  <p v-if="isError && !broadcasts" class="p-12 text-center text-red-500">
    Failed to load broadcasts.
  </p>
  <LoadingSpinner v-else-if="isLoading" message="Loading broadcasts..." className="p-12" />
  <p v-else-if="!broadcasts || broadcasts.length === 0" class="p-12 text-center text-slate-500">No broadcasts yet</p>
  <template v-else>
    <!-- Mobile screens: stacked cards, so nothing is cut off or scrolled. -->
    <ul aria-label="Broadcast history" class="divide-y divide-slate-200 md:hidden">
      <!-- React: `BroadcastCard` -->
      <li v-for="broadcast in broadcasts" :key="broadcast.id" class="flex flex-col gap-2 px-4 py-3">
        <div class="flex items-start justify-between gap-3">
          <p class="font-semibold break-words text-slate-900">{{ broadcast.title }}</p>
          <SeverityPill :severity="broadcast.severity" />
        </div>
        <ExpandableText :text="broadcast.body" className="leading-relaxed text-slate-700" />
        <p class="text-xs text-slate-500">
          <Texts :parts="[senderLabel(broadcast), ' · ', formatVisitDate(broadcast.createdAt)]" />
        </p>
      </li>
    </ul>

    <!-- Larger screens: table -->
    <div class="hidden overflow-x-auto md:block">
      <table class="min-w-full divide-y divide-slate-200">
        <TableHeader :headers="['Severity', 'Title', 'Body', 'Sent by', 'Sent at']" />
        <tbody class="divide-y divide-slate-200 bg-white">
          <TableRow v-for="broadcast in broadcasts" :key="broadcast.id">
            <TableCell>
              <SeverityPill :severity="broadcast.severity" />
            </TableCell>
            <TableCell className="font-medium">
              <!-- Titles can be up to 255 chars; wrap them like bodies. -->
              <p class="max-w-xs whitespace-normal break-words">{{ broadcast.title }}</p>
            </TableCell>
            <TableCell>
              <!-- Bodies can be long; let them wrap instead of widening the table. -->
              <ExpandableText :text="broadcast.body" className="min-w-64 max-w-md" />
            </TableCell>
            <TableCell>{{ senderLabel(broadcast) }}</TableCell>
            <TableCell>{{ formatVisitDate(broadcast.createdAt) }}</TableCell>
          </TableRow>
        </tbody>
      </table>
    </div>
  </template>
</template>
