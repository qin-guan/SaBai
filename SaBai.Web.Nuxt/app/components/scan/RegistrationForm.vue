<script setup lang="ts">
import { PhCircleNotch, PhMagnifyingGlass, PhUserPlus } from '@phosphor-icons/vue'
import { useQueryClient } from '@tanstack/vue-query'
import { toast } from 'vue-sonner'
import { newRegisterPatientVars, registerPatient } from '~/offline/mutations/patients'
import { createChildVitals, createPuberty } from '~/offline/mutations/visitRecords'
import {
  blankChildVitals,
  blankPuberty,
  childVitalsFields,
  isBlank,
  pubertyErrors,
  pubertyFields,
  showChildVitals,
  showPuberty,
  type ChildVitalsValues,
  type PubertyValues,
} from '~/utils/childVitals'
import { Button } from '@/components/ui/button'

/**
 * Registers a new patient with the captured photo, in the selected village.
 * The patient's details come first; the child health and puberty assessments
 * follow as titled sections when the age (and gender) call for them.
 */
const image = defineModel<string | null>('image', { required: true })
const emit = defineEmits<{ match: [] }>()

// The photo is not kept (too large for storage); the typed details are. Registration remarks
// go on the first visit, not the patient, so they are not part of the patient form's fields.
// The child health assessment and puberty are recorded here for children, on the first visit's
// vitals (they used to be on the vitals form).
type RegistrationFormValues = PatientFormValues & {
  registrationRemarks: string
  child: ChildVitalsValues
  puberty: PubertyValues
}
const blankRegistration = (): RegistrationFormValues => ({
  ...blankPatientForm(),
  registrationRemarks: '',
  child: blankChildVitals(),
  puberty: blankPuberty(),
})
const form = ref<RegistrationFormValues>(blankRegistration())
const draft = useFormDraft('register-patient', form)
// Like the other station forms, the save bar says when something typed is not saved yet.
const isDirty = computed(() => JSON.stringify(form.value) !== JSON.stringify(blankRegistration()))
// A draft saved before the remarks, child assessment or puberty fields existed lacks them.
const resumed = draft.resume(blankRegistration())
form.value = {
  ...blankRegistration(),
  ...resumed,
  child: { ...blankChildVitals(), ...resumed.child },
  puberty: { ...blankPuberty(), ...resumed.puberty },
}
const errors = ref<Partial<Record<keyof PatientFormValues, string>>>({})
const formEl = ref<HTMLFormElement>()
const { selectedVillageCodeId, selectedVillage } = useVillageCode()
const queryClient = useQueryClient()
const { mutateAsync, isPending: isRegistering } = useOfflineMutation(registerPatient)
const createChildMutation = useOfflineMutation(createChildVitals)
const createPubertyMutation = useOfflineMutation(createPuberty)

// Age today, from the date of birth typed so far (null until it is a date).
const age = computed(() => {
  if (!form.value.dateOfBirth)
    return null
  const born = new Date(form.value.dateOfBirth)
  return Number.isNaN(born.getTime()) ? null : calculateAge(born)
})
const showChildPanel = computed(() => age.value !== null && showChildVitals(age.value))
// Puberty asks the signs of the patient's gender, so it waits for one.
const pubertyGender = computed(() => (form.value.gender === 'male' || form.value.gender === 'female') ? form.value.gender : null)
const showPubertyPanel = computed(() => age.value !== null && showPuberty(age.value) && pubertyGender.value !== null)
const pubertyFormErrors = computed(() => (showPubertyPanel.value ? pubertyErrors(form.value.puberty) : {}))
const isSubmitting = ref(false)
const isSaving = computed(() => isSubmitting.value || isRegistering.value)
const { remember } = useRecentPatients()
// Every patient registered here is taken to have given all consents, so all of them are recorded
// with the registration (the face index needs face recognition consent before it enrols a face).
const consentTypes = Object.keys(CONSENT_LABELS) as ConsentType[]
const consentPatientId = ref<string | null>(null)
const recordConsent = useRecordConsent(consentPatientId)

async function submit() {
  if (isSaving.value)
    return
  errors.value = validatePatientForm(form.value)
  if (Object.keys(errors.value).length || Object.keys(pubertyFormErrors.value).length) {
    if (!Object.keys(errors.value).length)
      toast.error('Check the puberty ages before you save.')
    focusFirstInvalid(formEl.value)
    return
  }
  if (!image.value) {
    toast.error('Take a photo of the patient first.')
    return
  }
  if (!selectedVillageCodeId.value) {
    toast.error('Choose a village code first.')
    return
  }

  const values = form.value
  const village = selectedVillage.value
  if (!village) {
    toast.error('Choose a village code first.')
    return
  }

  // Only what is shown for the patient's age (and gender) is saved; a child with nothing answered gets no vitals record.
  const childAnswers = showChildPanel.value && !isBlank(values.child) ? childVitalsFields(values.child) : null
  const pubertyAnswers = showPubertyPanel.value && !isBlank(values.puberty) ? pubertyFields(values.puberty) : null

  isSubmitting.value = true
  try {
    const vars = newRegisterPatientVars(
      {
        name: values.name,
        identificationNumber: values.identificationNumber,
        contactNo: values.contactNo,
        gender: values.gender as 'male' | 'female',
        dateOfBirth: new Date(values.dateOfBirth).toISOString(),
        drugAllergy: values.drugAllergy,
        hasPoorCard: values.hasPoorCard,
        hasBS2Card: values.hasBS2Card,
        hasSabaiCard: values.hasSabaiCard,
        tags: values.tags,
      },
      { villageCodeId: village.id, code: village.code, name: village.name, colorHex: village.colorHex },
      // Child vitals and puberty belong to a vitals record, so one is opened with the visit.
      childAnswers || pubertyAnswers ? {} : undefined,
      values.registrationRemarks,
    )

    let outcome
    try {
      outcome = await mutateAsync(vars)
    }
    catch (error) {
      console.error('Error creating patient:', error)
      toast.error(getApiErrorMessage(error, 'Couldn\'t create the patient. Try again.'))
      return
    }

    remember(vars.id)

    // Offline they queue behind the registration (and its vitals record).
    if (vars.vitalsId) {
      const context = { vitalsId: vars.vitalsId, visitId: vars.visitId, patientId: vars.id, patientName: vars.name.trim() }
      if (childAnswers) {
        try {
          await createChildMutation.mutateAsync({ id: uuidv7(), ...context, fields: childAnswers })
        }
        catch (error) {
          console.error('Error saving the child health assessment:', error)
          toast.error('Patient created, but the child health assessment wasn\'t saved.', { description: getApiErrorMessage(error) })
        }
      }
      if (pubertyAnswers) {
        try {
          await createPubertyMutation.mutateAsync({ id: uuidv7(), ...context, fields: pubertyAnswers })
        }
        catch (error) {
          console.error('Error saving the puberty assessment:', error)
          toast.error('Patient created, but the puberty assessment wasn\'t saved.', { description: getApiErrorMessage(error) })
        }
      }
    }

    // Recorded before the face is enrolled, which the API only allows with face recognition
    // consent. Offline they queue behind the registration.
    consentPatientId.value = vars.id
    const consentsFailed: string[] = []
    for (const type of consentTypes) {
      try {
        await recordConsent.mutateAsync({ consentType: type, granted: true })
      }
      catch (error) {
        console.error(`Error recording ${type} consent:`, error)
        consentsFailed.push(CONSENT_LABELS[type])
      }
    }
    if (consentsFailed.length)
      toast.error(`Patient created, but these consents weren't recorded: ${consentsFailed.join(', ')}. Record them under "Privacy & disclosures" on the patient page.`)

    // Best-effort: the patient already exists, so a failure here must not discard the registration.
    // The photo and face enrolment need the server, which does not know a queued patient yet.
    if (outcome.queued) {
      toast.warning('Photo not saved. It needs a connection. Add it from the patient page once the registration is sent.')
    }
    else {
      try {
        const face = await setPatientPhotoAndFace(vars.id, image.value)
        queryClient.invalidateQueries({ queryKey: queryKeys.patients() })
        if (!face.enrolled)
          toast.warning(`Photo saved, but the face wasn't enrolled: ${face.reason}`, { description: FACE_CONSENT_HINT })
      }
      catch (error) {
        console.error('Error saving patient photo/face:', error)
        // With the reason: "the photo wasn't saved" alone leaves nothing to act on or report.
        toast.error('Patient created, but the photo or face wasn\'t saved. Add it again from the patient page.', { description: describeLoadError(error, '') || undefined })
      }
    }

    notifySaved(outcome, 'Patient created.', 'patient.register')
    image.value = null
    form.value = blankRegistration()
    draft.clear(form.value)
    errors.value = {}
    // Straight to the new patient's record: the visit is open, so the stations are one click away.
    await navigateTo(paths.patientDetail(vars.id))
  }
  finally {
    isSubmitting.value = false
  }
}

useSaveShortcut(submit, { enabled: () => !isSaving.value })
useKeyShortcut('m', () => emit('match'), { enabled: () => !isSaving.value })
useKeyShortcut('Escape', () => emit('match'), { enabled: () => !isSaving.value })
</script>

<template>
  <!-- The one place to work while registering (navy header), beside the capture panel. -->
  <AppPanel title="Register new patient" tone="primary">
    <template #actions>
      <!-- text-foreground: the navy header's white text must not carry into the white button. -->
      <Button size="sm" variant="outline" :disabled="isSaving" @click="emit('match')">
        <PhMagnifyingGlass aria-hidden="true" /> Match instead <ShortcutHint class="hidden kb:inline-flex" keys="M" />
      </Button>
    </template>
    <DraftNotice :restored-at="draft.restoredAt.value" @discard="form = draft.discard()" />
    <form ref="formEl" novalidate @submit.prevent="submit"
    @keydown.enter="enterMovesToNextField">
      <div class="flex flex-col gap-5">
        <div class="flex flex-col gap-3">
          <PatientFields v-model="form" :errors="errors" />
          <RegistrationRemarksField v-model="form.registrationRemarks" :disabled="isSaving" />
        </div>
        <FormSection v-if="showChildPanel" title="Child health assessment" hint="Examination findings for children aged 18 or under.">
          <ChildAssessmentFields v-model="form.child" />
        </FormSection>
        <FormSection v-if="showPubertyPanel && pubertyGender" title="Puberty" hint="Signs of puberty seen so far, and the age they started.">
          <PubertyAssessmentFields v-model="form.puberty" :gender="pubertyGender" :errors="pubertyFormErrors" />
        </FormSection>
      </div>
      <SaveBar>
        <span v-if="isDirty" class="text-xs font-semibold text-warning touch:text-sm">Unsaved changes</span>
        <Button type="submit" variant="success" :disabled="isSaving" :aria-busy="isSaving">
          <PhCircleNotch v-if="isSaving" class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
          <PhUserPlus v-else aria-hidden="true" />
          {{ isSaving ? 'Creating patient…' : 'Create patient' }}
        </Button>
      </SaveBar>
    </form>
  </AppPanel>
</template>
