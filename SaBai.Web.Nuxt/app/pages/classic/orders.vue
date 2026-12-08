<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { saBaiAPIEndpointsPharmacyOrdersGetEndpointQueryOptions } from '#classic/sdk-hooks'
import PageHeader from '~/classic/components/PageHeader.vue'
import PatientCode from '~/classic/components/PatientCode.vue'
import LoadingSpinner from '~/classic/components/LoadingSpinner.vue'
import TableHeader from '~/classic/components/TableHeader.vue'
import TableRow from '~/classic/components/TableRow.vue'
import TableCell from '~/classic/components/TableCell.vue'
import PendingOrderItem from '~/classic/components/orders/PendingOrderItem.vue'
import { apiConfig } from '~/classic/lib/api/config'
import { flattenPendingQueue } from '~/classic/lib/utils/pendingOrders'
import { formatVisitDate } from '~/classic/lib/utils/visit'
import { formatPatientNameWithId } from '~/classic/lib/utils/patient'
import { TextNodes } from '~/classic/components/scanFace/textNodes'
import { paths } from '~/classic/utils/paths'

definePageMeta({ layout: 'classic' })

const {
  data: groups,
  isLoading,
  isError,
} = useQuery(saBaiAPIEndpointsPharmacyOrdersGetEndpointQueryOptions(apiConfig))

const rows = computed(() => flattenPendingQueue(groups.value ?? []))
</script>

<template>
  <div class="min-h-screen flex-1 p-4 sm:p-6">
    <PageHeader
      :breadcrumbs="[{ label: 'Home', href: paths.home() }, { label: 'Orders' }]"
      title="Orders"
      description="Approve or reject pending prescriptions."
    />
    <div class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <h1 v-if="isError" class="text-red-500">An error has occurred!</h1>
      <LoadingSpinner
        v-else-if="isLoading"
        message="Loading orders..."
        className="p-12"
      />
      <div
        v-else-if="rows.length === 0"
        class="p-12 text-center text-slate-500"
      >
        No pending orders. Orders placed during consults will appear here.
      </div>
      <div v-else class="overflow-x-auto">
        <table class="min-w-full divide-y divide-slate-200">
          <TableHeader
            :headers="['Patient', 'Visit On', 'Diagnoses', 'Prescriptions']"
          />
          <tbody class="divide-y divide-slate-200 bg-white">
            <TableRow
              v-for="{ patient, visit } in rows"
              :key="visit.visitId"
              className="align-top"
            >
              <TableCell>
                <div class="flex w-32 flex-col items-center gap-1 text-center text-sm">
                  <PatientCode
                    :villageCode="patient.villageCode"
                    :villageColorHex="null"
                    :displayId="patient.displayId"
                    className="font-medium text-slate-900"
                  />
                  <p class="whitespace-normal text-slate-900">
                    {{ formatPatientNameWithId(patient.displayId, patient.name) }}
                  </p>
                </div>
              </TableCell>
              <TableCell className="text-sm text-slate-700">
                {{ formatVisitDate(visit.visitDate) }}
              </TableCell>
              <TableCell>
                <div class="w-48 sm:w-64">
                  <!-- Diagnoses -->
                  <p
                    v-if="visit.diagnoses.length === 0"
                    class="text-sm text-slate-500"
                  >
                    No diagnoses recorded
                  </p>
                  <ol
                    v-else
                    class="space-y-2 whitespace-normal text-sm text-slate-700"
                  >
                    <li v-for="(diagnosis, index) in visit.diagnoses" :key="index">
                      <p class="font-semibold text-slate-900"><TextNodes :parts="['Diagnosis ', String(index + 1)]" /></p>
                      <p v-if="diagnosis.category"><TextNodes :parts="['Category: ', diagnosis.category]" /></p>
                      <p>{{ diagnosis.details }}</p>
                    </li>
                  </ol>
                </div>
              </TableCell>
              <TableCell>
                <ul class="w-80 divide-y divide-slate-200 sm:w-96">
                  <PendingOrderItem
                    v-for="order in visit.orders"
                    :key="order.orderId"
                    :order="order"
                  />
                </ul>
              </TableCell>
            </TableRow>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
