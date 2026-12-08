<script setup lang="ts">
import { computed } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import {
  saBaiAPIEndpointsConsultsListByVisitGetEndpointQueryOptions,
  saBaiAPIEndpointsOrdersListGetEndpointQueryOptions,
} from '#classic/sdk-hooks'
import type { ConsultDto } from '~/classic/lib/mappers/consult.mapper'
import { apiConfig } from '~/classic/lib/api/config'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import { TextNodes } from '~/classic/components/scanFace/textNodes'
import ConsultCard from './ConsultCard.vue'

/**
 * Read-only list of previously-saved consults for a visit, most recent first.
 * A visit can accumulate multiple consults (append log), so this shows the
 * history alongside the form for recording a new one.
 */
const props = withDefaults(
  defineProps<{
    visitId: string
    editingId?: string | null
    onEdit?: (consult: ConsultDto) => void
  }>(),
  {
    editingId: null,
    onEdit: () => {},
  },
)

const { data: consults, isLoading } = useQuery(
  computed(() =>
    saBaiAPIEndpointsConsultsListByVisitGetEndpointQueryOptions(
      { path: { visitId: props.visitId } },
      apiConfig,
    ),
  ),
)

// Fetch this visit's orders once and group them by consult here.
const { data: allOrders } = useQuery(
  computed(() =>
    saBaiAPIEndpointsOrdersListGetEndpointQueryOptions(
      { query: { visitId: props.visitId } },
      apiConfig,
    ),
  ),
)

const ordersFor = (consultId: string) =>
  (allOrders.value ?? [])
    .filter((order) => order.consultId === consultId)
    .reverse()
</script>

<template>
  <LoadingSpinner v-if="isLoading" message="Loading previous consults..." className="p-6" />
  <section
    v-else-if="!(!consults || consults.length === 0)"
    class="mt-8 space-y-4 border-t border-slate-200 pt-8"
  >
    <h2 class="text-sm font-semibold text-slate-700">
      <TextNodes :parts="['Previous consults from this visit (', String(consults.length), ')']" />
    </h2>
    <div class="space-y-4">
      <ConsultCard
        v-for="consult in consults"
        :key="consult.id"
        :consult="consult"
        :orders="ordersFor(consult.id)"
        :editingId="editingId"
        :onEdit="onEdit"
      />
    </div>
  </section>
</template>
