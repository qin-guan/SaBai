<script setup lang="ts">
import { PhArrowCounterClockwise } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'

/**
 * Front desk: find the patient by face or by searching (name, ID, phone), then
 * start a visit for them — or register a new patient.
 *
 * Desktop: the camera on the left, the search box over the face matches on the
 * right. Phone: search, then the camera, then the matches; once a photo is
 * taken the camera folds into a one-line strip (thumbnail + Retake) so the
 * match is on screen without scrolling.
 */
type Mode = 'matching' | 'registering'
const image = ref<string | null>(null)
const mode = ref<Mode>('matching')
const { selectedVillage, isLoading } = useVillageCode()
const { isOnline } = useSyncState()
const step = computed<1 | 2>(() => (image.value ? 2 : 1))
useKeyShortcut('n', () => { mode.value = 'registering' }, { enabled: () => mode.value === 'matching' })
useHead({ title: "Scan Face · Sa'Bai" })
</script>

<template>
  <div class="flex flex-col gap-3">
    <PageHeader title="Scan Face" :breadcrumbs="[{ label: 'Home', to: '/' }, { label: 'Scan Face' }]" hide-title />
    <StateMessage
      v-if="!isOnline"
      kind="warning"
      message="You're offline. Face matching needs a connection, but search and registration still work."
    />
    <StateMessage
      v-if="!isLoading && !selectedVillage"
      kind="warning"
      message="No village code chosen. Choose one before you register a patient or start a visit."
    />

    <ScanSteps :current="step" />

    <!--
      Phone order is the DOM order (search, camera, matches); on desktop the
      camera spans the left column and search sits over the matches.
    -->
    <div class="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-start lg:gap-4">
      <div v-if="mode === 'matching'" class="min-w-0 lg:col-start-2 lg:row-start-1">
        <PatientSearch />
      </div>

      <!-- Phone, photo taken: a one-line strip instead of the full camera. -->
      <div
        v-if="image"
        class="flex items-center gap-3 rounded-lg border border-border bg-card p-2 lg:hidden"
      >
        <img :src="image" alt="Photo just taken" class="size-14 shrink-0 rounded-md object-cover">
        <p class="min-w-0 flex-1 text-sm">
          <span class="block font-semibold">Photo taken</span>
          <span class="block text-xs text-muted-foreground">Stays on this device until synced.</span>
        </p>
        <Button variant="outline" class="h-11 shrink-0" @click="image = null">
          <PhArrowCounterClockwise aria-hidden="true" /> Retake
        </Button>
      </div>

      <section
        class="flex flex-col gap-3 rounded-lg border border-border bg-card p-2 sm:p-4 lg:sticky lg:top-16 lg:col-start-1 lg:row-span-2 lg:row-start-1"
        :class="image && 'max-lg:hidden'"
        aria-label="Camera"
      >
        <ScanCamera v-model="image" />
        <p class="px-1 text-xs text-muted-foreground touch:text-sm">
          <span class="lg:hidden">Line their face up inside the oval, then press Capture. </span>
          Photo stays on this device until synced. Ask the patient (or guardian for children) before taking it.
        </p>
      </section>

      <div class="flex min-w-0 flex-col gap-3 lg:col-start-2" :class="mode === 'matching' ? 'lg:row-start-2' : 'lg:row-start-1'">
        <RegistrationForm v-if="mode === 'registering'" v-model:image="image" @match="mode = 'matching'" />
        <template v-else>
          <MatchingPatients v-if="image" :key="image" :image="image" @register="mode = 'registering'" />
          <template v-else>
            <div class="flex flex-col items-center gap-1 rounded-lg border border-border bg-card px-4 py-10 text-center max-lg:hidden">
              <p class="text-sm font-semibold">
                Take a photo to find the patient
              </p>
              <p class="text-xs text-muted-foreground touch:text-sm">
                Line their face up inside the oval, then press Capture.
              </p>
            </div>
            <RegisterNewPatientCard title="Register new patient" subtitle="You can take their photo during registration" @register="mode = 'registering'" />
          </template>
        </template>
      </div>
    </div>
  </div>
</template>
