<script setup lang="ts">
useHead({ title: "Analytics · Sa'Bai" })

const range = ref<DateRange>(lastDays(14))
const valid = computed(() => rangeError(range.value.from, range.value.to) === null)

const { data, isLoading, isError, error, isFetching } = useDailyAnalytics(range, valid)
const medications = useMedicationAnalytics(range, valid)
</script>

<template>
  <div>
    <PageHeader
      title="Analytics"
      description="How many patients came through each station, day by day, and which medication was dispensed."
      :breadcrumbs="[{ label: 'Home', to: '/' }, { label: 'Analytics' }]"
    />

    <AppPanel title="Days" class="mb-3">
      <RangePicker v-model="range" />
    </AppPanel>

    <StateMessage
      v-if="isError && !data"
      kind="error"
      :message="describeLoadError(error, 'Couldn\'t load analytics. Only admin, member, doctor and auditor accounts can open this page.')"
    />
    <StateMessage v-else-if="isLoading || !data" kind="loading" message="Loading analytics..." />
    <div v-else :aria-busy="isFetching" :class="isFetching && 'opacity-60'">
      <SummaryTiles :totals="data.totals" />
      <DailyBarChart :days="data.days" />
      <DiagnosisBreakdown :categories="data.diagnosisCategories" />
      <StateMessage
        v-if="medications.isError.value && !medications.data.value"
        kind="error"
        class="mb-3 border border-border bg-card"
        :message="describeLoadError(medications.error.value, 'Couldn\'t load the medication figures. Check the connection and reload.')"
      />
      <MedicationUsage
        v-else-if="medications.data.value"
        :ingredients="medications.data.value.ingredients"
        :from="medications.data.value.from"
        :to="medications.data.value.to"
        :aria-busy="medications.isFetching.value"
        :class="medications.isFetching.value && !isFetching && 'opacity-60'"
      />
      <DailyTable :days="data.days" :totals="data.totals" />
    </div>
  </div>
</template>
