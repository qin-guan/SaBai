<script setup lang="ts">
import { PhArrowCounterClockwise, PhFloppyDisk } from '@phosphor-icons/vue'
import type { PatientDetail } from '~/composables/usePatientData'
import { Button } from '@/components/ui/button'

/**
 * Patient details, edited in place on the patient record like the station
 * forms: fields are always editable, unsaved input is kept as a draft, and
 * the save bar (Ctrl+S) appears with the changes.
 */
const props = defineProps<{ patient: PatientDetail }>()

const formEl = ref<HTMLFormElement>()
const { form, draft, errors, registrationFormErrors, under18, newPhoto, isDirty, isSaving, submit, reset } = usePatientEditForm(() => props.patient, formEl)
const showCamera = ref(false)

// On phones the two long field groups start closed (tap to open); a save attempt with problems opens them.
const compact = useCompactScreen()
const triedSave = ref(false)
function save() {
  triedSave.value = true
  return submit()
}
const showPatientFields = computed(() => Object.keys(errors.value).length > 0)
const showRegistrationFields = computed(() => triedSave.value && Object.keys(registrationFormErrors.value).length > 0)

useSaveShortcut(save)
const guard = useUnsavedChangesGuard(isDirty, { save, discard: reset })
</script>

<template>
  <form ref="formEl" novalidate aria-label="Patient details" @submit.prevent="save" @keydown.enter="enterMovesToNextField">
    <DraftNotice :restored-at="draft.restoredAt.value" @discard="reset" />
    <div class="flex flex-col gap-3">
      <AppPanel
        title="Patient details"
        :description="compact ? 'Name, gender, date of birth, drug allergies, ID, contact, cards and tags' : undefined"
        collapsible
        :default-open="!compact"
        :force-open="showPatientFields"
      >
        <PatientFields :model-value="form" :errors="errors" />
      </AppPanel>
      <AppPanel
        title="Registration details"
        description="Recorded at registration and kept on the patient's first visit."
        collapsible
        :default-open="!compact"
        :force-open="showRegistrationFields"
      >
        <PatientRegistrationFields v-model="form.registration" :gender="form.gender" :under18="under18" :errors="registrationFormErrors" />
      </AppPanel>
      <AppPanel
        title="Profile photo & face"
        :description="props.patient.hasPhoto ? 'Photo on file' : 'No photo yet'"
        collapsible
        :default-open="showCamera || !!newPhoto"
      >
        <template #actions>
          <Button v-if="!showCamera && !newPhoto" size="sm" variant="outline" @click="showCamera = true">
            {{ props.patient.hasPhoto ? 'Retake photo' : 'Take photo' }}
          </Button>
        </template>
        <p class="text-xs text-muted-foreground touch:text-sm" :class="(showCamera || newPhoto) && 'mb-3'">
          {{ props.patient.hasPhoto
            ? 'A new photo replaces the current one and re-enrols the patient\'s face.'
            : 'Take a photo to set the profile photo and enrol the patient\'s face for face search.' }}
        </p>
        <WebcamCapture v-if="showCamera || newPhoto" v-model="newPhoto" :size="240" />
      </AppPanel>
    </div>
    <SaveBar v-if="isDirty || draft.restoredAt.value">
      <span class="text-xs font-semibold text-warning touch:text-sm">Unsaved changes</span>
      <Button variant="outline" @click="reset(); showCamera = false">
        <PhArrowCounterClockwise aria-hidden="true" /> Reset
      </Button>
      <Button type="submit" variant="success" :disabled="isSaving">
        <PhFloppyDisk aria-hidden="true" />
        {{ isSaving ? 'Saving…' : 'Save details' }}
      </Button>
    </SaveBar>
    <UnsavedChangesDialog :guard="guard" what="the patient details" />
  </form>
</template>
