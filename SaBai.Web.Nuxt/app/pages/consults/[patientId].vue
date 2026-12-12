<script setup lang="ts">
import type { ConsultFormState } from '~/components/consults/ConsultForm.vue'
import type { VisitConsult } from '~/offline/mutations/visitRecords'

definePageMeta({ patientLink: 'consults' })
const { patient, visits, selectedVisitId, selectedVisit, isLoading } = usePatientStation('patientId', 'latest')

const route = useRoute()
const requestedConsultId = computed(() => {
  const raw = typeof route.query.consult === 'string' ? route.query.consult.trim() : ''
  return raw.length > 0 ? raw : null
})
const { data: requestedConsult, isLoading: isConsultLoading } = useConsult(requestedConsultId)
// Only its first load holds the page: a consult the server does not have (yet) has no data, and every
// refetch would otherwise swap the page, consult form included, for the skeleton (see useFirstLoad).
const showConsultLoading = useFirstLoad(isConsultLoading, requestedConsultId)

const appliedConsultId = ref<string | null>(null)
watch(
  [requestedConsult, visits],
  ([consult, visitList]) => {
    if (!consult || !visitList || appliedConsultId.value === consult.id)
      return
    const targetId = String(consult.visitId)
    if (visitList.some(v => v.id.toString() === targetId)) {
      selectedVisitId.value = targetId
      appliedConsultId.value = consult.id
    }
  },
  { immediate: true },
)

// The saved consults are listed once, beside the form; their Amend action loads one into the form.
const consultForm = ref<{ startAmend: (consult: VisitConsult) => void } | null>(null)
const formState = ref<ConsultFormState>({ amendingId: null, dirty: false })
</script>

<template>
  <StationPage
    v-model:visit-id="selectedVisitId"
    station="consults"
    title="Consult"
    :patient="patient"
    :visits="visits"
    :selected-visit="selectedVisit"
    :is-loading="isLoading || (requestedConsultId !== null && showConsultLoading)"
    empty-message="This patient has no visits. Start a visit first to record a consult."
    choose-message="Choose a visit to record a consult."
  >
    <template #default="{ visit, patient: p, abandoned }">
      <!-- Findings to see before anything else stay above both columns, on phones too. -->
      <ClinicalFlags :visit-id="visit.id" :visit-date="visit.date" :patient="p" />
      <div class="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
        <!--
          The form comes first in the page (and so first on phones and for the keyboard): it is the work.
          On wide screens the visit's context sits in the left column, to read before writing; its
          reference panels (grey headers) step back from the form's navy one.
        -->
        <VisitFormLock :locked="abandoned">
          <ConsultForm
            :key="visit.id"
            ref="consultForm"
            :visit-id="visit.id"
            :patient-name="p.name"
            :patient="p"
            :visit="visit"
            @state="formState = $event"
          />
        </VisitFormLock>
        <aside class="flex min-w-0 flex-col gap-4 lg:sticky lg:top-[calc(var(--app-header-h)+var(--patient-strip-h,0px)+1rem)] lg:order-first lg:max-h-[calc(100dvh-var(--app-header-h)-var(--patient-strip-h,0px)-2rem)] lg:overflow-y-auto" aria-label="This visit's vitals, vision and saved consults">
          <VisitSummaryPanel :patient-id="p.id" :visit-id="visit.id" :registration-remarks="visit.registrationRemarks" :patient="p" :visit-date="visit.date" />
          <VitalsFlowsheet :patient-id="p.id" :current-visit-id="visit.id" tone="reference" collapsible collapse-key="consult-vitals-flowsheet" :default-open="false" />
          <PreviousConsults
            :visit-id="visit.id"
            :highlight-consult-id="requestedConsultId"
            :patient="p"
            :visit="visit"
            :amending-id="formState.amendingId"
            :can-amend="!formState.dirty && !abandoned"
            @amend="consultForm?.startAmend($event)"
          />
        </aside>
      </div>
    </template>
  </StationPage>
</template>
