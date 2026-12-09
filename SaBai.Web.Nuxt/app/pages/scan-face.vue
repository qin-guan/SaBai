<script setup lang="ts">
import { PhUserPlus } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'

/**
 * Front desk: find the patient by face or by searching (name, ID, phone), then
 * start a visit for them — or register a new patient.
 */
type Mode = 'matching' | 'registering'
const image = ref<string | null>(null)
const mode = ref<Mode>('matching')
const { selectedVillage, isLoading } = useVillageCode()
const { isOnline } = useSyncState()
useKeyShortcut('n', () => { mode.value = 'registering' }, { enabled: () => mode.value === 'matching' && !image.value })
useHead({ title: "Scan Face · Sa'Bai" })
</script>

<template>
  <!-- Page regions are spaced alike (gap-4); the header's own margin is dropped so it is not doubled. -->
  <div class="flex flex-col gap-4">
    <PageHeader title="Scan Face" :breadcrumbs="[{ label: 'Home', to: '/' }, { label: 'Scan Face' }]" />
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
    <div class="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start">
      <AppPanel title="Capture" class="lg:sticky lg:top-[calc(var(--app-header-h)+1rem)]">
        <WebcamCapture v-model="image" :size="400" />
      </AppPanel>
      <div class="flex min-w-0 flex-col gap-4">
        <PatientSearch v-if="mode === 'matching'" />
        <RegistrationForm v-if="mode === 'registering'" v-model:image="image" @match="mode = 'matching'" />
        <MatchingPatients v-else-if="image" :key="image" :image="image" @register="mode = 'registering'" />
        <AppPanel v-else title="Face matches">
          <template #actions>
            <Button size="sm" @click="mode = 'registering'">
              <PhUserPlus aria-hidden="true" /> Register new patient <ShortcutHint class="hidden kb:inline-flex" keys="N" />
            </Button>
          </template>
          <StateMessage message="Take a photo to find matching patients." />
        </AppPanel>
      </div>
    </div>
  </div>
</template>
