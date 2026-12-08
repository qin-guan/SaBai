<script setup lang="ts">
import { Button } from '@/components/ui/button'
import { REFERRAL_STATE_LABELS, referralStateBadgeClass } from '~/utils/referral'

/**
 * Read-only chart review of a patient (Epic's "Chart Review" / snapshot): the
 * problem list, medication history, past consults and referrals, so a doctor
 * sees the history without opening each visit. Each section is shown only
 * when the signed-in role may read its data; with none readable nothing is
 * rendered. Lists are stacked rows rather than tables so they fit a phone.
 */
const props = defineProps<{ patientId: string }>()

const chart = usePatientChart(() => props.patientId)

const MEDICATIONS_SHOWN = 10
const showAllMedications = ref(false)
const shownMedications = computed(() =>
  showAllMedications.value ? chart.medications.value : chart.medications.value.slice(0, MEDICATIONS_SHOWN),
)

const consultCount = computed(() => chart.encounters.value.reduce((sum, e) => sum + e.consults.length, 0))
const stateKey = (state: string) => state as keyof typeof REFERRAL_STATE_LABELS
</script>

<template>
  <div v-if="chart.hasAnySection.value" class="flex min-w-0 flex-col gap-3">
    <AppPanel
      v-if="chart.canReadConsults.value"
      title="Problem list"
      collapsible
      default-open
      collapse-key="chart-problems"
      flush
    >
      <StateMessage v-if="chart.consultsLoading.value" kind="loading" message="Loading past consults…" />
      <StateMessage v-else-if="chart.consultsError.value" kind="error" message="Couldn't load the past consults." />
      <template v-else>
        <div class="border-b border-border px-3 py-2">
          <h3 class="text-xs font-semibold text-muted-foreground touch:text-sm">
            Past medical history
          </h3>
          <template v-if="chart.pastMedicalHistory.value">
            <p class="whitespace-pre-wrap break-words">
              {{ chart.pastMedicalHistory.value.text }}
            </p>
            <p class="mt-0.5 text-xs text-muted-foreground touch:text-sm">
              from {{ formatChartDate(chart.pastMedicalHistory.value.date) }}<template v-if="chart.pastMedicalHistory.value.doctorNickname">, Dr. {{ chart.pastMedicalHistory.value.doctorNickname }}</template>
            </p>
          </template>
          <p v-else class="text-xs text-muted-foreground touch:text-sm">
            None recorded.
          </p>
        </div>
        <div class="px-3 pt-2">
          <h3 class="text-xs font-semibold text-muted-foreground touch:text-sm">
            Diagnoses from past visits
          </h3>
        </div>
        <p v-if="chart.problems.value.length === 0" class="px-3 pb-2 text-xs text-muted-foreground touch:text-sm">
          No diagnoses recorded yet.
        </p>
        <ul v-else class="divide-y divide-border">
          <li v-for="problem in chart.problems.value" :key="`${problem.category}|${problem.details}`" class="flex flex-col gap-0.5 px-3 py-2">
            <p class="break-words">
              <span class="font-semibold">{{ problem.details }}</span>
              <span class="text-muted-foreground"> · {{ diagnosisCategoryLabel(problem.category) }}</span>
            </p>
            <p class="text-xs text-muted-foreground touch:text-sm">
              <span class="tabular-nums">×{{ problem.visitCount }} {{ problem.visitCount === 1 ? 'visit' : 'visits' }}</span>
              · last {{ formatChartDate(problem.lastRecorded) }}
            </p>
          </li>
        </ul>
      </template>
    </AppPanel>

    <AppPanel
      v-if="chart.canReadMedications.value"
      title="Medications"
      :description="chart.medicationsLoading.value ? undefined : `${chart.medications.value.length} ordered`"
      collapsible
      default-open
      collapse-key="chart-medications"
      flush
    >
      <StateMessage v-if="chart.medicationsLoading.value" kind="loading" message="Loading medications…" />
      <StateMessage v-else-if="chart.medicationsError.value || chart.consultsError.value" kind="error" message="Couldn't load the medications." />
      <StateMessage v-else-if="chart.medications.value.length === 0" message="No medication ordered yet." />
      <template v-else>
        <ul class="divide-y divide-border">
          <li v-for="order in shownMedications" :key="order.id" class="flex flex-col gap-0.5 px-3 py-2" :data-order-status="order.status">
            <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <p class="min-w-0 break-words">
                <span class="font-semibold">{{ order.activeIngredientName }}</span>
                <span class="tabular-nums"> · {{ formatQuantity(order.quantity, order.unitOfMeasurement) }}</span>
              </p>
              <OrderStatusBadge :status="order.status" />
            </div>
            <p v-if="order.dosageInstructions" class="break-words text-muted-foreground">
              {{ order.dosageInstructions }}
            </p>
            <p class="text-xs text-muted-foreground touch:text-sm">
              {{ formatChartDate(order.visitDate) }}
            </p>
          </li>
        </ul>
        <div v-if="chart.medications.value.length > MEDICATIONS_SHOWN || chart.cancelledMedicationCount.value > 0" class="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border px-3 py-2">
          <Button
            v-if="chart.medications.value.length > MEDICATIONS_SHOWN"
            type="button"
            variant="outline"
            size="sm"
            :aria-expanded="showAllMedications"
            @click="showAllMedications = !showAllMedications"
          >
            {{ showAllMedications ? `Show the ${MEDICATIONS_SHOWN} most recent` : `Show all ${chart.medications.value.length}` }}
          </Button>
          <p v-if="chart.cancelledMedicationCount.value > 0" class="text-xs text-muted-foreground touch:text-sm">
            {{ chart.cancelledMedicationCount.value }} cancelled {{ chart.cancelledMedicationCount.value === 1 ? 'order' : 'orders' }} not shown.
          </p>
        </div>
      </template>
    </AppPanel>

    <AppPanel
      v-if="chart.canReadConsults.value"
      title="Consults"
      :description="chart.consultsLoading.value ? undefined : `${consultCount} ${consultCount === 1 ? 'consult' : 'consults'}`"
      collapsible
      default-open
      collapse-key="chart-consults"
      flush
    >
      <StateMessage v-if="chart.consultsLoading.value" kind="loading" message="Loading past consults…" />
      <StateMessage v-else-if="chart.consultsError.value" kind="error" message="Couldn't load the past consults." />
      <StateMessage v-else-if="consultCount === 0" message="No consults recorded yet." />
      <ol v-else class="divide-y divide-border">
        <li v-for="encounter in chart.encounters.value" :key="encounter.visit.id" class="flex flex-col gap-2 px-3 py-2">
          <h3 class="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-semibold">
            <span
              class="size-2.5 shrink-0"
              :style="{ backgroundColor: encounter.visit.villageColorHex }"
              aria-hidden="true"
            />
            <span>{{ formatChartDate(encounter.visit.date) }}</span>
            <span class="font-normal text-muted-foreground">· {{ encounter.visit.villageName }}</span>
          </h3>
          <p v-if="encounter.consults.length === 0" class="text-xs text-muted-foreground touch:text-sm">
            No consult at this visit.
          </p>
          <ul v-else class="flex flex-col gap-2">
            <li v-for="consult in encounter.consults" :key="consult.id" class="flex flex-col gap-1 border-l-2 border-band-border pl-2">
              <p class="text-xs font-semibold text-muted-foreground touch:text-sm">
                <template v-if="consult.doctorNickname">
                  Dr. {{ consult.doctorNickname }}
                </template>
                <template v-else>
                  Consult
                </template>
              </p>
              <ul v-if="consult.diagnoses.length > 0" class="flex flex-col gap-0.5" aria-label="Diagnoses">
                <li v-for="(diagnosis, index) in consult.diagnoses" :key="index" class="break-words">
                  <span class="font-semibold">{{ diagnosis.details }}</span>
                  <span class="text-muted-foreground"> · {{ diagnosisCategoryLabel(diagnosis.category) }}</span>
                </li>
              </ul>
              <p v-else class="text-xs text-muted-foreground touch:text-sm">
                No diagnosis recorded.
              </p>
              <p v-if="consult.plan" class="whitespace-pre-wrap break-words">
                <span class="font-semibold">Plan:</span> {{ consult.plan }}
              </p>
              <p v-if="consult.referredFor" class="break-words">
                <span class="font-semibold">Referred for:</span> {{ consult.referredFor }}
              </p>
              <div>
                <Button as-child variant="outline" size="sm">
                  <NuxtLink :to="paths.consultsDetail(props.patientId, encounter.visit.id, consult.id)">
                    Open consult<span class="sr-only"> from {{ formatChartDate(consult.date) }}</span>
                  </NuxtLink>
                </Button>
              </div>
            </li>
          </ul>
        </li>
      </ol>
    </AppPanel>

    <AppPanel
      v-if="chart.canReadReferrals.value"
      title="Referrals"
      :description="chart.referralsLoading.value ? undefined : `${chart.referrals.value.length} ${chart.referrals.value.length === 1 ? 'referral' : 'referrals'}`"
      collapsible
      default-open
      collapse-key="chart-referrals"
      flush
    >
      <StateMessage v-if="chart.referralsLoading.value" kind="loading" message="Loading referrals…" />
      <StateMessage v-else-if="chart.referralsError.value" kind="error" message="Couldn't load the referrals." />
      <StateMessage v-else-if="chart.referrals.value.length === 0" message="No referrals yet." />
      <ul v-else class="divide-y divide-border">
        <li v-for="referral in chart.referrals.value" :key="referral.id" class="flex flex-col gap-1 px-3 py-2">
          <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <p class="min-w-0 break-words font-semibold">
              {{ referral.referredFor }}
            </p>
            <span
              class="inline-flex w-fit shrink-0 items-center border px-1.5 py-0.5 text-[0.8125rem] font-semibold"
              :class="referralStateBadgeClass(stateKey(referral.referralState))"
            >
              {{ REFERRAL_STATE_LABELS[stateKey(referral.referralState)] ?? referral.referralState }}
            </span>
          </div>
          <p class="text-xs text-muted-foreground touch:text-sm">
            {{ formatChartDate(referral.createdAt) }}
          </p>
          <div>
            <Button as-child variant="outline" size="sm">
              <NuxtLink :to="paths.referralsDetail(referral.id)">
                Open referral<span class="sr-only"> for {{ referral.referredFor }}</span>
              </NuxtLink>
            </Button>
          </div>
        </li>
      </ul>
    </AppPanel>
  </div>
</template>
