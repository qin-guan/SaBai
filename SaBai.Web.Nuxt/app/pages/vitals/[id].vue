<script setup lang="ts">
definePageMeta({ patientLink: 'vitals' })
const { patient, visits, selectedVisitId, selectedVisit, isLoading } = usePatientStation('id', 'latest')
</script>

<template>
  <StationPage
    v-model:visit-id="selectedVisitId"
    station="vitals"
    title="Patient vitals"
    allow-edit
    :patient="patient"
    :visits="visits"
    :selected-visit="selectedVisit"
    :is-loading="isLoading"
    summary-prefix="Vitals for the visit on"
    empty-message="No visits yet. Start one with New visit above."
    choose-message="Choose a visit to see its vitals."
  >
    <template #default="{ visit, patient: p, abandoned }">
      <VisitFormLock :locked="abandoned">
        <VitalsForm :key="visit.id" :visit-id="visit.id" :visit-date="visit.date" :patient="p" />
      </VisitFormLock>
    </template>
  </StationPage>
</template>
