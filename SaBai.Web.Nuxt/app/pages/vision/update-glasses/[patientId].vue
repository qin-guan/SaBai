<script setup lang="ts">
definePageMeta({ patientLink: 'vision' })
const { patient, visits, selectedVisitId, selectedVisit, isLoading } = usePatientStation('patientId', 'latest')
</script>

<template>
  <StationPage
    v-model:visit-id="selectedVisitId"
    station="vision"
    title="Update glasses"
    :patient="patient"
    :visits="visits"
    :selected-visit="selectedVisit"
    :is-loading="isLoading"
    summary-prefix="Vision record for the visit on"
    empty-message="No visits yet. Start one with New visit above, then update the glasses."
    choose-message="Choose a visit to see its vision record."
  >
    <template #default="{ visit, patient: p, abandoned }">
      <!-- Edits the full eyesight record, so it uses the eyesight endpoints. -->
      <VisitFormLock :locked="abandoned">
        <EyesightForm :key="visit.id" :visit-id="visit.id" :patient-id="p.id" :patient-name="p.name" />
      </VisitFormLock>
    </template>
  </StationPage>
</template>
