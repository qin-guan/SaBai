<script setup lang="ts">
import { PhCircleNotch, PhMagnifyingGlass, PhUserPlus } from '@phosphor-icons/vue'
import { useQueryClient } from '@tanstack/vue-query'
import { toast } from 'vue-sonner'
import { newRegisterPatientVars, pendingDisplayId, registerPatient } from '~/offline/mutations/patients'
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
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'

/** Registers a new patient with the captured photo, in the selected village. */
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
// Consents the patient gave at the desk, recorded with the registration. Never pre-ticked and
// not kept in the draft: each one is staff confirming what this patient agreed to.
const consentTypes = Object.keys(CONSENT_LABELS) as ConsentType[]
const noConsents = (): Record<ConsentType, boolean> => ({
  NoticeOfPrivacyPractices: false,
  BiometricFaceRecognition: false,
  ClinicalDataSharing: false,
})
const consents = ref(noConsents())
const allConsentsTicked = computed(() => consentTypes.every(t => consents.value[t]))
function setAllConsents(granted: boolean) {
  for (const t of consentTypes)
    consents.value[t] = granted
}
const consentPatientId = ref<string | null>(null)
const recordConsent = useRecordConsent(consentPatientId)
const lastCreated = ref<{ id: string, name: string, displayId: string, visitId: string, pendingCardNumber: boolean } | null>(null)
const blankJourney: Journey = {
  vitals: false,
  vision: false,
  consult: false,
  dental: false,
  dentalReferred: false,
  pharmacyOrders: 0,
  pharmacyPending: 0,
}

async function submit() {
  if (isSaving.value)
    return
  errors.value = validatePatientForm(form.value)
  if (Object.keys(errors.value).length || Object.keys(pubertyFormErrors.value).length) {
    if (!Object.keys(errors.value).length)
      toast.error('Please check the puberty ages before saving.')
    focusFirstInvalid(formEl.value)
    return
  }
  if (!image.value) {
    toast.error('Please capture a face image before submitting.')
    return
  }
  if (!selectedVillageCodeId.value) {
    toast.error('Please select a village code before submitting.')
    return
  }

  const values = form.value
  const village = selectedVillage.value
  if (!village) {
    toast.error('Please select a village code before submitting.')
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
      toast.error(getApiErrorMessage(error, 'Failed to create patient. Please try again.'))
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
          toast.error('Patient created, but the child health assessment was not saved.', { description: getApiErrorMessage(error) })
        }
      }
      if (pubertyAnswers) {
        try {
          await createPubertyMutation.mutateAsync({ id: uuidv7(), ...context, fields: pubertyAnswers })
        }
        catch (error) {
          console.error('Error saving the puberty assessment:', error)
          toast.error('Patient created, but the puberty assessment was not saved.', { description: getApiErrorMessage(error) })
        }
      }
    }

    // Recorded before the face is enrolled, which the API only allows with face recognition
    // consent. Offline they queue behind the registration.
    consentPatientId.value = vars.id
    const consentsFailed: string[] = []
    for (const type of consentTypes.filter(t => consents.value[t])) {
      try {
        await recordConsent.mutateAsync({ consentType: type, granted: true })
      }
      catch (error) {
        console.error(`Error recording ${type} consent:`, error)
        consentsFailed.push(CONSENT_LABELS[type])
      }
    }
    if (consentsFailed.length)
      toast.error(`Patient created, but these consents were not recorded: ${consentsFailed.join(', ')}. Record them under "Privacy & disclosures" on the patient page.`)

    // Best-effort: the patient already exists, so a failure here must not discard the registration.
    // The photo and face enrolment need the server, which does not know a queued patient yet.
    if (outcome.queued) {
      toast.warning('The photo and face enrolment need a connection. Add the photo from the patient page once the registration has been sent.')
    }
    else {
      try {
        const face = await setPatientPhotoAndFace(vars.id, image.value)
        queryClient.invalidateQueries({ queryKey: queryKeys.patients() })
        if (!face.enrolled)
          toast.warning(`Photo saved, but the face was not enrolled: ${face.reason}`, { description: FACE_CONSENT_HINT })
      }
      catch (error) {
        console.error('Error saving patient photo/face:', error)
        toast.error('Patient created, but the photo or face could not be saved. You can retry from the patient page.')
      }
    }

    notifySaved(outcome, 'Patient created successfully!')
    lastCreated.value = {
      id: vars.id,
      name: vars.name.trim(),
      displayId: outcome.queued ? pendingDisplayId(village.code) : outcome.result.displayId,
      visitId: vars.visitId,
      pendingCardNumber: outcome.queued,
    }
    image.value = null
    form.value = blankRegistration()
    consents.value = noConsents()
    draft.clear(form.value)
    errors.value = {}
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
  <AppPanel title="Register new patient">
    <template #actions>
      <Button size="sm" variant="outline" :disabled="isSaving" @click="emit('match')">
        <PhMagnifyingGlass aria-hidden="true" /> Match Instead <ShortcutHint class="hidden kb:inline-flex" keys="M" />
      </Button>
    </template>
    <div
      v-if="lastCreated"
      role="status"
      class="mb-3 flex flex-col gap-1.5 border border-success/40 bg-success-subtle px-3 py-2 text-xs touch:text-sm"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p>
          Registered
          <NuxtLink
            :to="paths.patientDetail(lastCreated.id)"
            class="font-semibold text-primary underline-offset-2 hover:underline"
            :title="`Open ${lastCreated.name}'s record`"
          >
            {{ lastCreated.name }} ({{ lastCreated.displayId }})
          </NuxtLink>
          and opened a visit.<template v-if="lastCreated.pendingCardNumber">
            The card number is assigned when the registration reaches the server.
          </template>
        </p>
        <NuxtLink
          :to="paths.patientDetail(lastCreated.id)"
          class="font-semibold text-primary hover:underline"
        >
          Open record →
        </NuxtLink>
      </div>
      <JourneyTracker
        :journey="blankJourney"
        :patient-id="lastCreated.id"
        :visit-id="lastCreated.visitId"
        size="compact"
      />
    </div>
    <DraftNotice :restored-at="draft.restoredAt.value" @discard="form = draft.discard()" />
    <form ref="formEl" novalidate @submit.prevent="submit"
    @keydown.enter="enterMovesToNextField">
      <PatientFields v-model="form" :errors="errors" />
      <RegistrationRemarksField v-model="form.registrationRemarks" class="mt-3" :disabled="isSaving" />
      <fieldset v-if="showChildPanel" class="mt-3 border border-border">
        <legend class="sr-only">
          Child health assessment
        </legend>
        <div class="border-b border-border px-3 py-1.5">
          <p class="font-semibold">
            Child health assessment
          </p>
          <p class="text-xs text-muted-foreground touch:text-sm">
            Examination findings for children under 18.
          </p>
        </div>
        <ChildAssessmentFields v-model="form.child" class="p-3" />
      </fieldset>
      <fieldset v-if="showPubertyPanel && pubertyGender" class="mt-3 border border-border">
        <legend class="sr-only">
          Puberty
        </legend>
        <div class="border-b border-border px-3 py-1.5">
          <p class="font-semibold">
            Puberty
          </p>
          <p class="text-xs text-muted-foreground touch:text-sm">
            Signs of puberty seen so far, and the age they started.
          </p>
        </div>
        <PubertyAssessmentFields v-model="form.puberty" :gender="pubertyGender" :errors="pubertyFormErrors" class="p-3" />
      </fieldset>
      <fieldset class="mt-3 border border-border">
        <legend class="sr-only">
          Consents given by the patient
        </legend>
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-1.5">
          <p class="font-semibold">
            Patient consents to
          </p>
          <Button type="button" size="sm" variant="outline" @click="setAllConsents(!allConsentsTicked)">
            {{ allConsentsTicked ? 'Clear all' : 'Tick all' }}
          </Button>
        </div>
        <div class="grid grid-cols-1 divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <div v-for="t in consentTypes" :key="t" class="flex min-h-9 items-center gap-2 px-3 py-1.5 touch:min-h-11">
            <Checkbox :id="`rc-${t}`" v-model="consents[t]" />
            <Label :for="`rc-${t}`" class="flex-1 cursor-pointer">{{ CONSENT_LABELS[t] }}</Label>
          </div>
        </div>
        <p
          v-if="!consents.BiometricFaceRecognition"
          class="border-t border-border px-3 py-1.5 text-xs text-muted-foreground touch:text-sm"
        >
          Without face recognition consent the photo is saved, but the patient cannot be matched by face.
        </p>
      </fieldset>
      <SaveBar>
        <Button type="submit" variant="success" :disabled="isSaving" :aria-busy="isSaving">
          <PhCircleNotch v-if="isSaving" class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
          <PhUserPlus v-else aria-hidden="true" />
          {{ isSaving ? 'Creating new patient...' : 'Create New Patient' }}
        </Button>
      </SaveBar>
    </form>
  </AppPanel>
</template>
