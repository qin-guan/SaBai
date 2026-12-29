<script setup lang="ts">
useHead({ title: "Analytics · Sa'Bai" })

// The clinic runs for about ten days, twice a year: a week is set against the week before by default.
const range = ref<DateRange>(lastDays(7))
const compareMode = ref<CompareMode>('previous')
const compareFrom = ref('')
const age = ref<AgeGroup>('All')
const metric = ref<MetricKey>('patientsSeen')
const selectedDay = ref(lastDays(1).to)
const valid = computed(() => rangeError(range.value.from, range.value.to) === null)

const { data, isLoading, isError, error, isFetching } = useDailyAnalytics(range, valid, age)
const medications = useMedicationAnalytics(range, valid, age)
const dental = useDentalTreatmentAnalytics(range, valid, age)

const comparison = computed(() => comparisonRange(range.value, compareMode.value, compareFrom.value))
const comparing = computed(() => comparison.value !== null)
// With nothing to compare the queries are off; the selected range only keeps their keys valid.
const comparedRange = computed(() => comparison.value ?? range.value)
const compared = useDailyAnalytics(comparedRange, comparing, age)
const comparedMedications = useMedicationAnalytics(comparedRange, comparing, age)
const comparedDental = useDentalTreatmentAnalytics(comparedRange, comparing, age)
const comparedTreatments = computed(() => {
  const d = comparedDental.data.value
  return comparing.value && d && d.from === comparison.value!.from && d.to === comparison.value!.to && d.age === age.value ? d.treatments : null
})
/** The compared days' figures, once they are the ones asked for (not the last comparison still on screen). */
const comparedData = computed(() => {
  const d = compared.data.value
  return comparing.value && d && d.from === comparison.value!.from && d.to === comparison.value!.to && d.age === age.value ? d : null
})
const comparedIngredients = computed(() => {
  const d = comparedMedications.data.value
  return comparing.value && d && d.from === comparison.value!.from && d.to === comparison.value!.to && d.age === age.value ? d.ingredients : null
})
// Query one day for gender counts; the main summaries remain range totals.
const dayRange = computed(() => ({ from: selectedDay.value, to: selectedDay.value }))
const selectedExists = computed(() => !!data.value?.days.some(d => d.date === selectedDay.value))
const selectedStats = useDailyAnalytics(dayRange, () => valid.value && selectedExists.value, age)
const selectedGenders = computed(() => {
  const d = selectedStats.data.value
  return d?.from === selectedDay.value && d.to === selectedDay.value && d.age === age.value ? d.genders : null
})
const comparedDay = computed(() => {
  const index = data.value?.days.findIndex(d => d.date === selectedDay.value) ?? -1
  return comparedData.value?.days[index]?.date ?? ''
})
const comparedDayRange = computed(() => ({ from: comparedDay.value, to: comparedDay.value }))
const comparedDayStats = useDailyAnalytics(comparedDayRange, () => comparing.value && !!comparedDay.value, age)
const comparedGenders = computed(() => {
  const d = comparedDayStats.data.value
  return comparing.value && comparedDay.value && d?.from === comparedDay.value && d.to === comparedDay.value && d.age === age.value ? d.genders : null
})
const comparedLabel = computed(() => (comparison.value ? rangeLabel(comparison.value) : undefined))
</script>

<template>
  <div class="flex flex-col gap-4">
    <PageHeader
      title="Analytics"
      description="Patient flow by station, dental treatments, medication dispensed, and comparison with earlier days or another clinic."
      :breadcrumbs="[{ label: 'Home', to: '/' }, { label: 'Analytics' }]"
    />

    <!-- What the whole page shows: a quiet grey strip (not a band panel), so the figures below lead. -->
    <FilterBar standalone role="group" aria-label="Days and patients">
      <RangePicker v-model="range" v-model:compare-mode="compareMode" v-model:compare-from="compareFrom" v-model:age="age" />
    </FilterBar>

    <StateMessage
      v-if="isError && !data"
      kind="error"
      :message="describeLoadError(error, 'Couldn\'t load analytics. Only admin, member, doctor and auditor accounts can open this page.')"
    />
    <StateMessage v-else-if="isLoading || !data" kind="loading" message="Loading analytics…" class="border border-border bg-card" />
    <div v-else class="flex flex-col gap-4" :aria-busy="isFetching" :class="isFetching && 'opacity-60'">
      <p v-if="comparing && compared.isError.value && !comparedData" role="alert" class="border border-border bg-card px-3 py-2 text-xs text-destructive touch:text-sm">
        {{ describeLoadError(compared.error.value, 'Couldn\'t load the days to compare with. Check the connection and reload.') }}
      </p>
      <p v-if="age !== 'All'" class="border border-band-border bg-accent px-3 py-2 text-xs font-semibold text-accent-foreground touch:text-sm" data-age-note>
        {{ age === 'Under18' ? 'Under 18' : 'Aged 18 and over' }} only, by age on the day of each record. Stock covers all ages.
      </p>
      <SummaryTiles v-model:metric="metric" :totals="data.totals" :compared="comparedData?.totals" />
      <DailyBarChart v-model:metric="metric" v-model:selected-day="selectedDay" :days="data.days" :compared="comparedData?.days" :compared-label="comparedLabel" />
      <GenderBreakdown
        v-if="selectedGenders"
        :genders="selectedGenders"
        :compared="comparedGenders || undefined"
        :day="selectedDay"
        :compared-day="comparedGenders ? comparedDay : undefined"
      />
      <StateMessage v-else-if="selectedStats.isError.value" kind="error" :message="describeLoadError(selectedStats.error.value, 'Couldn’t load the gender counts for this day.')" />
      <StateMessage v-else kind="loading" message="Loading gender counts for the selected day…" />
      <StateMessage v-if="comparing && comparedDay && comparedDayStats.isError.value" kind="error" :message="describeLoadError(comparedDayStats.error.value, 'Couldn’t load the comparison day’s gender counts.')" />
      <DiagnosisBreakdown :categories="data.diagnosisCategories" :compared="comparedData?.diagnosisCategories" />
      <StateMessage
        v-if="dental.isError.value && !dental.data.value"
        kind="error"
        :message="describeLoadError(dental.error.value, 'Couldn\'t load the dental treatment figures. Check the connection and reload.')"
      />
      <DentalTreatments
        v-else-if="dental.data.value"
        :treatments="dental.data.value.treatments"
        :patients-treated="dental.data.value.patientsTreated"
        :compared="comparedTreatments"
        :aria-busy="dental.isFetching.value"
        :class="dental.isFetching.value && !isFetching && 'opacity-60'"
      />
      <StateMessage
        v-if="medications.isError.value && !medications.data.value"
        kind="error"
        :message="describeLoadError(medications.error.value, 'Couldn\'t load the medication figures. Check the connection and reload.')"
      />
      <MedicationUsage
        v-else-if="medications.data.value"
        :ingredients="medications.data.value.ingredients"
        :from="medications.data.value.from"
        :to="medications.data.value.to"
        :compared="comparedIngredients"
        :aria-busy="medications.isFetching.value"
        :class="medications.isFetching.value && !isFetching && 'opacity-60'"
      />
      <DailyTable :days="data.days" :totals="data.totals" :compared-totals="comparedData?.totals" :compared-label="comparedLabel" />
      <MetricGuide />
    </div>
  </div>
</template>
