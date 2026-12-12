<script setup lang="ts">
definePageMeta({ patientLink: 'dental' })
// Defaults to the most recent visit, which is where the dental station records.
const { patient, visits, selectedVisitId, selectedVisit, isLoading } = usePatientStation('patientId', 'latest')
</script>

<template>
  <StationPage
    v-model:visit-id="selectedVisitId"
    station="dental"
    title="Dental consult"
    :patient="patient"
    :visits="visits"
    :selected-visit="selectedVisit"
    :is-loading="isLoading"
    summary-prefix="Recording the dental consult for the visit on"
    empty-message="This patient has no visits. Start a visit first to record a dental consult."
    choose-message="Choose a visit to record a dental consult."
  >
    <template #default="{ visit, patient: p, abandoned }">
      <VisitFormLock :locked="abandoned">
        <DentalForm :key="visit.id" :visit-id="visit.id" :patient-id="p.id" :patient-name="p.name" />
      </VisitFormLock>
    </template>
  </StationPage>
</template>
