<script setup lang="ts">
import { PhCheck, PhFloppyDisk, PhPlus, PhTrash } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { createConsult, updateConsult } from '~/offline/mutations/visitRecords'
import type { VisitConsult } from '~/offline/mutations/visitRecords'
import type { CreateReferralContext } from '~/offline/mutations/referrals'
import type { SaBaiAPIEndpointsPatientsVisitsGetItem } from '@sabai/sdk/types'
import type { PatientDetail } from '~/composables/usePatientData'
import { REFERRAL_CATEGORY_OPTIONS, REFERRAL_SUMMARY_MAX_LENGTH } from '@/utils/referral'
import { runsToPick, todayIsoDate } from '@/utils/referralRun'
import { PROBLEM_QUICK_ADD_LIMIT, emptyDiagnosisLine, formatChartDate, problemInForm, quickAddProblems } from '@/utils/chart'
import type { ProblemListEntry } from '@/utils/chart'

/**
 * The doctor's consultation form for one visit. A new consult is appended on
 * save. When the visit already has one, the form starts as a short prompt
 * instead: the saved consults are listed (once) in PreviousConsults beside it,
 * each with its Amend action, which the page passes here (`startAmend`, PATCH,
 * text and diagnoses only); the prompt only offers to write another one.
 * The form reports what it is doing (`state`) so that list can mark the
 * consult being amended and hold off amends over unsaved input.
 * `patient` and `visit` let a referral made offline show in the referral list
 * before it reaches the server. A new consult starts from the patient's problem
 * list: the latest past medical history is carried into its field and earlier
 * diagnoses can be added with one tap.
 */
const props = defineProps<{
  visitId: string
  patientName?: string
  patient?: PatientDetail
  visit?: SaBaiAPIEndpointsPatientsVisitsGetItem
}>()
export interface ConsultFormState {
  /** The saved consult being amended, if any. */
  amendingId: string | null
  /** Unsaved input that an amend would replace. */
  dirty: boolean
  /** The prompt is showing instead of the form. */
  choosing: boolean
}
const emit = defineEmits<{ state: [state: ConsultFormState] }>()

const consultFormSchema = z.object({
  pastMedicalHistory: z.string().trim().optional(),
  consultation: z.string().trim().optional(),
  treatmentPlan: z.string().trim().optional(),
  remarks: z.string().trim().optional(),
  referredFor: z.string().optional(),
  referralSummary: z.string().trim().max(REFERRAL_SUMMARY_MAX_LENGTH, `Keep the summary to ${REFERRAL_SUMMARY_MAX_LENGTH} characters or fewer`).optional(),
  referralNotes: z.string().trim().optional(),
  referralRunId: z.string().optional(),
  diagnoses: z.array(
    z.object({
      // Set for a diagnosis already saved on the consult being amended; kept so the amend updates it instead of adding another.
      id: z.string().optional(),
      details: z.string().trim().min(1, 'Diagnosis details are required'),
      category: z.string().min(1, 'Choose a category'),
    }),
  ),
  orders: z.array(
    z.object({
      medicationActiveIngredientId: z.string().min(1, 'Choose a medication'),
      quantity: z.string().trim().min(1, 'Quantity is required').refine((val) => {
        const n = Number(val)
        return Number.isInteger(n) && n >= 1
      }, 'Quantity must be a whole number of at least 1'),
      dosageInstructions: z.string().trim().min(1, 'Dosage instructions are required'),
      remarks: z.string().trim().optional(),
    }),
  ).default([]),
})
type ConsultFormValues = z.infer<typeof consultFormSchema>

// The patient's earlier consults across all visits, this visit's included (its history and diagnoses are the most recent truth).
const history = usePatientProblemHistory(() => props.patient?.id ?? null)
// The past medical history carried into a new consult, as part of its baseline (see syncCarry). Untouched, it is not "unsaved".
const carry = ref(history.pastMedicalHistory.value)

let nextKey = 1
// Stable key for the first diagnosis so a blank form always compares equal.
const blank = () => ({
  pastMedicalHistory: carry.value?.text ?? '',
  consultation: '',
  treatmentPlan: '',
  remarks: '',
  referredFor: 'Not Referred',
  referralSummary: '',
  referralNotes: '',
  referralRunId: '',
  diagnoses: [{ key: 0, details: '', category: '' }] as DiagnosisLine[],
  orders: [] as OrderLine[],
})

interface DiagnosisLine { key: number, id?: string, details: string, category: string }
interface OrderLine { key: number, medicationActiveIngredientId: string, quantity: string, dosageInstructions: string, remarks: string }

const form = ref(blank())

const { data: consultsData } = useVisitConsults(() => props.visitId)
const savedConsults = computed(() => consultsData.value ?? [])
// Null while writing a new consult; otherwise the saved consult being amended.
// `snapshot` is what the form was loaded from: the baseline for "unsaved".
const amending = ref<{ id: string, date: string, snapshot: VisitConsult } | null>(null)
const isAmending = computed(() => amending.value !== null)

/** The form's values for amending `consult`; diagnosis keys follow the list so the same consult always gives the same values. */
function amendValues(consult: VisitConsult): ReturnType<typeof blank> {
  const values = blank()
  values.pastMedicalHistory = consult.pastMedicalHistory ?? ''
  values.consultation = consult.consultation ?? ''
  values.treatmentPlan = consult.treatmentPlan ?? ''
  values.remarks = consult.remarks ?? ''
  if (consult.diagnoses.length > 0)
    values.diagnoses = consult.diagnoses.map((d, i) => ({ key: i, id: d.id, details: d.details, category: d.category ?? '' }))
  return values
}
/** What the form is compared against (and reset to): blank for a new consult, the loaded consult for an amend. */
const baseline = () => amending.value ? amendValues(amending.value.snapshot) : blank()

// A new consult and each amend keep their own draft, so one never overwrites or restores the other.
// The key follows `amending`, which is always changed in the same step as the form and the draft baseline (see startAmend/leaveAmend).
const draft = useFormDraft(() => amending.value ? `consult-amend:${amending.value.id}` : `consult:${props.visitId}`, form)
form.value = draft.resume(blank())
// Drafts saved before the referral summary and run existed lack them.
form.value.referralSummary ??= ''
form.value.referralRunId ??= ''
// Drafts saved before orders were by active ingredient named a brand instead; that choice cannot carry over.
form.value.orders = (form.value.orders ?? []).map(o => ({ ...o, medicationActiveIngredientId: o.medicationActiveIngredientId ?? '' }))
nextKey = Math.max(0, ...form.value.diagnoses.map(d => d.key), ...form.value.orders.map(o => o.key)) + 1
// Whether the doctor has gone on to write a new consult (or one was restored), so the choice is not offered again over their input.
const chosenNew = ref(draft.restoredAt.value !== null)
const errors = ref<Record<string, string>>({})
const formEl = ref<HTMLFormElement>()
// Times this form for the station wait estimate.
const serviceTimer = useServiceTimer('consults', formEl, () => form.value)

/** The line to put a previous diagnosis on: the first completely empty one, else a new one at the end. */
function lineForProblem() {
  let index = emptyDiagnosisLine(form.value.diagnoses)
  if (index === -1) {
    form.value.diagnoses.push({ key: nextKey++, details: '', category: '' })
    index = form.value.diagnoses.length - 1
  }
  return index
}

function addProblem(problem: ProblemListEntry) {
  if (problemInForm(problem, form.value.diagnoses))
    return
  const index = lineForProblem()
  const line = form.value.diagnoses[index]!
  line.category = problem.category ?? ''
  line.details = problem.details
  delete errors.value[`diagnoses.${index}.category`]
  delete errors.value[`diagnoses.${index}.details`]
  nextTick(() => formEl.value?.querySelectorAll<HTMLElement>('[data-diagnosis-details]')[index]?.focus())
}

const showAllProblems = ref(false)
const quickAdd = computed(() => quickAddProblems(history.problems.value, showAllProblems.value))
const problemsLabelId = useId()

function addDiagnosis() {
  form.value.diagnoses.push({ key: nextKey++, details: '', category: '' })
  nextTick(() => {
    const selects = formEl.value?.querySelectorAll<HTMLSelectElement>('[data-diagnosis-category]')
    selects?.[selects.length - 1]?.focus()
  })
}

function removeDiagnosis(index: number) {
  form.value.diagnoses.splice(index, 1)
  errors.value = {}
}

function addOrder() {
  form.value.orders.push({ key: nextKey++, medicationActiveIngredientId: '', quantity: '1', dosageInstructions: '', remarks: '' })
  nextTick(() => {
    const selects = formEl.value?.querySelectorAll<HTMLElement>('[data-order-medication]')
    selects?.[selects.length - 1]?.focus()
  })
}

function removeOrder(index: number) {
  form.value.orders.splice(index, 1)
  errors.value = {}
}

// Doctors order by active ingredient from what is available now (the server
// reserves stock when the order is placed). Several lines for one ingredient
// share what is available.
const availability = useIngredientAvailability()

/** What each order line may still ask for: the ingredient's available units less the other lines' quantities. */
function optionsForLine(index: number) {
  const others = form.value.orders
    .filter((_, i) => i !== index)
    .map(o => ({ ingredientId: o.medicationActiveIngredientId, quantity: Number(o.quantity) }))
  return orderableIngredients(availability.data.value ?? [], { staged: stagedQuantities(others) })
}
const lineOptions = computed(() => form.value.orders.map((_, index) => optionsForLine(index)))
const lineChoice = (index: number) =>
  lineOptions.value[index]?.find(o => o.ingredientId === form.value.orders[index]?.medicationActiveIngredientId)
/** The unit beside a line's quantity field, following the number typed ("1 tablet", "2 tablets"). */
function lineUnit(index: number) {
  const text = form.value.orders[index]?.quantity.trim()
  return quantityUnit(lineChoice(index)?.unit, text ? Number(text) : null) || undefined
}

/** Stock errors for the order lines (on top of the schema's checks). */
function orderStockErrors(): Record<string, string> {
  const result: Record<string, string> = {}
  form.value.orders.forEach((order, index) => {
    const choice = lineChoice(index)
    if (!order.medicationActiveIngredientId || !choice)
      return
    if (choice.outOfStock) {
      result[`orders.${index}.medicationActiveIngredientId`] = `${choice.name} is out of stock. Choose another medication.`
      return
    }
    const message = orderQuantityError(order.quantity, choice)
    if (message)
      result[`orders.${index}.quantity`] = message
  })
  return result
}

/** Shown while typing, before a save is tried: asking for more than is available. */
function liveQuantityError(index: number) {
  const choice = lineChoice(index)
  const quantity = Number(form.value.orders[index]?.quantity)
  if (!choice || choice.outOfStock || !Number.isFinite(quantity) || quantity <= choice.remaining)
    return undefined
  return `Only ${formatQuantity(choice.remaining, choice.unit)} available`
}

function ingredientName(id: string) {
  return availability.data.value?.find(a => a.ingredientId === id)?.ingredientName ?? 'Medication'
}

const { user } = useCurrentUser()
const consultMutation = useOfflineMutation(createConsult)
const amendMutation = useOfflineMutation(updateConsult)
const createReferral = useCreateReferral()
const { data: referralRuns } = useReferralRunsList()
const createOrderMutation = useCreateOrder()
const isSaving = computed(() => consultMutation.isPending.value || amendMutation.isPending.value)

function referralContext(consultDate: string): CreateReferralContext | undefined {
  const { patient, visit } = props
  if (!patient || !visit)
    return undefined
  return {
    patientId: patient.id,
    patientName: patient.name,
    hasPhoto: patient.hasPhoto,
    villageCodeId: visit.villageCodeId,
    villageCode: visit.villageCode,
    villageColorHex: visit.villageColorHex,
    doctorId: user.value?.id ?? '',
    doctorNickname: user.value?.nickname ?? '',
    consultDate,
    patientDateOfBirth: patient.dateOfBirth,
    patientGender: patient.gender,
    patientContactNo: patient.contactNo,
  }
}

async function submit() {
  // The choice panel has nothing to save (the Ctrl+S shortcut still reaches here).
  if (isSaving.value || showChoice.value)
    return
  const parsed = consultFormSchema.safeParse(form.value)
  const stockErrors = orderStockErrors()
  if (!parsed.success || Object.keys(stockErrors).length > 0) {
    errors.value = {
      ...stockErrors,
      ...(parsed.success ? {} : Object.fromEntries(parsed.error.issues.map(i => [i.path.join('.'), i.message]))),
    }
    toast.error(parsed.success ? 'Some medication orders are for more than is available.' : 'Fill in all required fields, then save.')
    await nextTick()
    focusFirstInvalid(formEl.value)
    return
  }
  const data: ConsultFormValues = parsed.data
  if (amending.value) {
    await submitAmend(amending.value.id, data)
    return
  }
  const hasReferral = Boolean(data.referredFor && data.referredFor !== 'Not Referred')
  // A run that has since stopped accepting referrals (or left) would make the server refuse the referral.
  if (hasReferral && data.referralRunId) {
    const today = todayIsoDate()
    const stillOpen = runsToPick((referralRuns.value ?? []).filter(r => r.date >= today)).some(r => r.id === data.referralRunId)
    if (referralRuns.value && !stillOpen) {
      errors.value = { referralRunId: 'This run no longer takes referrals. Choose another run or leave it unscheduled.' }
      toast.error('Choose a run that is still open.')
      await nextTick()
      focusFirstInvalid(formEl.value)
      return
    }
  }
  errors.value = {}
  const consultId = uuidv7()
  const consultDate = new Date().toISOString()

  let outcome
  try {
    outcome = await consultMutation.mutateAsync({
      id: consultId,
      visitId: props.visitId,
      patientId: props.patient?.id,
      patientName: props.patientName,
      doctorId: user.value?.id ?? '',
      doctorNickname: user.value?.nickname ?? '',
      date: consultDate,
      pastMedicalHistory: data.pastMedicalHistory || null,
      consultation: data.consultation || null,
      treatmentPlan: data.treatmentPlan || null,
      remarks: data.remarks || null,
      referredFor: hasReferral ? data.referredFor! : null,
      referralSummary: hasReferral && data.referralSummary ? data.referralSummary : null,
      referralNotes: hasReferral && data.referralNotes ? data.referralNotes : null,
      diagnoses: data.diagnoses.map(d => ({ id: uuidv7(), details: d.details, category: d.category as DiagnosisCategory })),
    })
  }
  catch (error) {
    toast.error(getApiErrorMessage(error, "Couldn't save the consult."))
    return
  }
  // Before the form is cleared for the next consult.
  serviceTimer.saved()
  notifySaved(outcome, 'Consult saved.')

  if (hasReferral) {
    try {
      // Queued behind the consult when the consult itself is waiting to be sent.
      await createReferral.mutateAsync({
        consultId,
        visitId: props.visitId,
        referredFor: data.referredFor!,
        referralSummary: data.referralSummary || undefined,
        referralNotes: data.referralNotes || undefined,
        referralRunId: data.referralRunId || undefined,
        context: referralContext(consultDate),
      })
      if (!outcome.queued) toast.success('Referral added.')
    }
    catch (error) {
      toast.error(getApiErrorMessage(error, "Couldn't add the referral."))
    }
  }

  // Each order is placed against the saved consult (queued behind it when the
  // consult is waiting to be sent). One the server cannot cover (409: someone
  // else took the stock meanwhile) does not stop the others or the consult.
  const notPlaced: string[] = []
  for (const order of data.orders) {
    const name = ingredientName(order.medicationActiveIngredientId)
    try {
      await createOrderMutation.mutateAsync({
        id: uuidv7(),
        consultId,
        medicationActiveIngredientId: order.medicationActiveIngredientId,
        ingredientName: name,
        unit: availability.data.value?.find(a => a.ingredientId === order.medicationActiveIngredientId)?.unitOfMeasurement,
        quantity: Number(order.quantity),
        dosageInstructions: order.dosageInstructions.trim(),
        remarks: order.remarks?.trim() || null,
        createdAt: consultDate,
        context: props.patient && props.visit
          ? {
              patientId: props.patient.id,
              patientDisplayId: props.patient.displayId,
              patientName: props.patient.name,
              villageCode: props.visit.villageCode ?? props.patient.villageCode ?? null,
              visitId: props.visit.id,
              visitDate: props.visit.date,
              diagnoses: data.diagnoses.map(d => ({ category: d.category as DiagnosisCategory, details: d.details })),
              isLowStock: false,
            }
          : undefined,
      })
    }
    catch (error) {
      notPlaced.push(`${name}: ${getApiErrorMessage(error, 'not placed')}`)
    }
  }
  if (notPlaced.length > 0) {
    toast.error(
      `Consult saved, but ${notPlaced.length === 1 ? "1 medication order wasn't" : `${notPlaced.length} medication orders weren't`} placed`,
      {
        description: `${notPlaced.join('; ')}. ${notPlaced.length === 1 ? 'Add it' : 'Add them'} again under This visit's consults with another medication or a smaller quantity.`,
        duration: 15_000,
      },
    )
  }
  else if (data.orders.length > 0 && !outcome.queued) {
    toast.success(data.orders.length === 1 ? 'Medication order placed.' : `${data.orders.length} medication orders placed.`)
  }

  resetForm()
}

/** Saves the amended text and diagnoses; orders and the referral are not part of an amend. */
async function submitAmend(consultId: string, data: ConsultFormValues) {
  errors.value = {}
  let outcome
  try {
    outcome = await amendMutation.mutateAsync({
      id: consultId,
      visitId: props.visitId,
      patientId: props.patient?.id,
      patientName: props.patientName,
      pastMedicalHistory: data.pastMedicalHistory ?? '',
      consultation: data.consultation ?? '',
      treatmentPlan: data.treatmentPlan ?? '',
      remarks: data.remarks ?? '',
      diagnoses: data.diagnoses.map(d => ({ id: d.id ?? uuidv7(), details: d.details, category: d.category as DiagnosisCategory })),
    })
  }
  catch (error) {
    // E.g. 423 once the 24 hours have passed: the server's message says so, and what was typed stays.
    toast.error(getApiErrorMessage(error, "Couldn't save the changes."))
    return
  }
  notifySaved(outcome, 'Consult changes saved.')
  leaveAmend(false)
}

useSaveShortcut(submit)

// A new consult resets the form when saved, so anything differing from the baseline is unsaved.
const isDirty = computed(() => JSON.stringify(form.value) !== JSON.stringify(baseline()))
const guard = useUnsavedChangesGuard(isDirty, {
  save: submit,
  discard: resetForm,
})

/** Puts the form back to its baseline, taking the latest carried history now rather than waiting for the watcher. */
function resetForm() {
  carry.value = history.pastMedicalHistory.value
  form.value = baseline()
  draft.clear(form.value)
}

/**
 * Keeps the carried past medical history current as the patient's consults load or change (it may arrive after the form
 * is mounted, or change after a save). The baseline, the form and the draft baseline move together, and only while the
 * doctor has typed nothing and no draft was restored, so typed text is never overwritten and the untouched pre-filled
 * form is not "unsaved" (no guard, no draft, the choice panel still shows). While the form is dirty the carry waits; it
 * is applied once the form is clean again (saved, discarded, or edited back to the baseline).
 */
function syncCarry() {
  if (isAmending.value || isDirty.value || draft.restoredAt.value)
    return
  const latest = history.pastMedicalHistory.value
  if (JSON.stringify(latest) === JSON.stringify(carry.value))
    return
  carry.value = latest
  form.value = blank()
  draft.clear(form.value)
}
watch([history.pastMedicalHistory, isDirty, draft.restoredAt], syncCarry)

/** Where the past medical history came from, while the field still holds exactly that text. */
const carriedHint = computed(() => {
  const carried = carry.value
  if (isAmending.value || !carried || form.value.pastMedicalHistory !== carried.text)
    return undefined
  const doctor = carried.doctorNickname ? `, Dr. ${carried.doctorNickname}` : ''
  return `Carried forward from ${formatChartDate(carried.date)}${doctor}. Edit it if anything has changed.`
})

// Typing (or restoring a draft) means the choice was made; clearing the text again must not swap the form for the panel.
watch(isDirty, (dirty) => {
  if (dirty)
    chosenNew.value = true
})

/** Offered while the visit has a saved consult and nothing is being written yet. */
const showChoice = computed(() =>
  !isAmending.value && !chosenNew.value && savedConsults.value.length > 0 && !isDirty.value && !draft.restoredAt.value)

const choiceEl = ref<ComponentPublicInstance>()
async function focusFirstField() {
  await nextTick()
  formEl.value?.querySelector<HTMLElement>('textarea')?.focus()
}
async function focusChoice() {
  await nextTick()
  const heading = choiceEl.value?.$el.querySelector('h2') as HTMLElement | null | undefined
  // A heading is not focusable by default; -1 lets a script (not the Tab key) move focus to it.
  heading?.setAttribute('tabindex', '-1')
  heading?.focus()
}

function startNew() {
  chosenNew.value = true
  focusFirstField()
}

function startAmend(consult: VisitConsult) {
  serviceTimer.reset()
  errors.value = {}
  // The key, the form and the draft baseline switch together, so a pending draft write cannot land under the wrong key.
  amending.value = { id: consult.id, date: consult.date, snapshot: consult }
  form.value = draft.resume(amendValues(consult))
  nextKey = Math.max(0, ...form.value.diagnoses.map(d => d.key), ...form.value.orders.map(o => o.key)) + 1
  focusFirstField()
}

/** Back to the choice. `keepDraft` (Cancel) stores typed edits under the amend's draft; after a save the draft is dropped. */
function leaveAmend(keepDraft: boolean) {
  if (keepDraft)
    draft.flush()
  else draft.clear(form.value)
  amending.value = null
  resetForm()
  chosenNew.value = false
  errors.value = {}
  serviceTimer.reset()
  focusChoice()
}

/** Amend `consult`, asked for from the list of this visit's consults. Refused over unsaved input (the list disables it then). */
function requestAmend(consult: VisitConsult) {
  if (isDirty.value || consult.isEditLocked || amending.value?.id === consult.id)
    return
  if (amending.value)
    draft.flush()
  startAmend(consult)
}
defineExpose({ startAmend: requestAmend })

watch(
  () => ({ amendingId: amending.value?.id ?? null, dirty: isDirty.value, choosing: showChoice.value }),
  state => emit('state', state),
  { immediate: true, deep: true },
)

/** The prompt's one-line account of what is already saved. */
const savedSummary = computed(() => {
  const list = savedConsults.value
  if (list.length !== 1)
    return `${list.length} consults are already saved for this visit.`
  const [only] = list
  const by = only!.doctorNickname ? `Dr. ${only!.doctorNickname} saved` : 'A consult was saved'
  return `${by} a consult for this visit on ${formatVisitDate(only!.date)}.`
})
const allLocked = computed(() => savedConsults.value.every(c => c.isEditLocked))

function showSavedConsults() {
  const panel = document.getElementById('visit-consults')
  panel?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const heading = panel?.querySelector<HTMLElement>('h2 button') ?? panel?.querySelector<HTMLElement>('h2')
  if (heading && heading.tagName === 'H2')
    heading.setAttribute('tabindex', '-1')
  heading?.focus({ preventScroll: true })
}
</script>

<template>
  <form ref="formEl" novalidate aria-label="Doctor's consult form" class="min-w-0" @submit.prevent="submit"
    @keydown.enter="enterMovesToNextField">
    <AppPanel v-if="showChoice" id="consult-choice" ref="choiceEl" :title="savedConsults.length === 1 ? 'Consult already saved' : 'Consults already saved'">
      <div class="flex flex-col gap-3 text-sm">
        <p class="font-semibold">
          {{ savedSummary }}
        </p>
        <p v-if="!allLocked" class="text-muted-foreground">
          To correct {{ savedConsults.length === 1 ? 'it' : 'one' }}, choose <span class="font-semibold text-foreground">Amend</span> on
          {{ savedConsults.length === 1 ? 'it' : 'that consult' }} under
          <a href="#visit-consults" class="font-medium text-primary underline hover:text-primary/80" @click.prevent="showSavedConsults">This visit's consults</a>.
          Medication orders can be added there too.
        </p>
        <p v-else class="text-muted-foreground">
          {{ savedConsults.length === 1 ? 'It was' : 'They were' }} saved over 24 hours ago, so {{ savedConsults.length === 1 ? 'it' : 'they' }} can no longer be amended. See
          <a href="#visit-consults" class="font-medium text-primary underline hover:text-primary/80" @click.prevent="showSavedConsults">This visit's consults</a>.
        </p>
        <div class="flex flex-col gap-1.5 border-t border-border pt-3">
          <Button class="w-full sm:w-auto sm:self-start" @click="startNew">
            <PhPlus aria-hidden="true" /> Write another consult
          </Button>
          <p class="text-xs text-muted-foreground touch:text-sm">
            Only for a separate consultation, such as a second doctor seeing the patient.
          </p>
        </div>
      </div>
    </AppPanel>
    <DraftNotice v-if="!showChoice" :restored-at="draft.restoredAt.value" @discard="form = draft.discard()" />
    <AppPanel v-if="!showChoice" :title="amending ? `Amending consult from ${formatVisitDate(amending.date)}` : 'Doctor\'s consult form'">
      <div class="flex flex-col gap-3">
        <FormField v-slot="{ id, describedby }" label="Past medical history" :hint="carriedHint">
          <Textarea :id="id" v-model="form.pastMedicalHistory" :rows="3" placeholder="e.g. Asthma since childhood" :aria-describedby="describedby" />
        </FormField>
        <FormField v-slot="{ id }" label="Consultation">
          <Textarea :id="id" v-model="form.consultation" :rows="8" placeholder="e.g. Cough for 2 weeks, no fever" />
        </FormField>

        <fieldset class="flex flex-col gap-2">
          <legend class="mb-1 text-xs font-semibold touch:text-sm">
            Diagnoses <span class="text-destructive" aria-hidden="true">*</span><span class="sr-only">(at least one, required)</span>
          </legend>
          <div v-if="!isAmending && history.problems.value.length > 0" role="group" :aria-labelledby="problemsLabelId" class="flex flex-col gap-1.5">
            <p :id="problemsLabelId" class="text-xs font-semibold text-muted-foreground touch:text-sm">
              Previous diagnoses
            </p>
            <ul class="flex flex-wrap gap-1.5">
              <li v-for="problem in quickAdd" :key="`${problem.category}|${problem.details.toLowerCase()}`" class="max-w-full">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  class="h-auto min-h-8 max-w-full flex-wrap justify-start gap-x-1.5 whitespace-normal py-1 text-left touch:min-h-11 touch:text-sm"
                  :disabled="problemInForm(problem, form.diagnoses)"
                  @click="addProblem(problem)"
                >
                  <PhCheck v-if="problemInForm(problem, form.diagnoses)" aria-hidden="true" />
                  <span class="break-words">{{ diagnosisCategoryLabel(problem.category) }}: {{ problem.details }}</span>
                  <span class="text-xs font-normal text-muted-foreground touch:text-sm">last {{ formatChartDate(problem.lastRecorded) }}</span>
                  <span v-if="problem.visitCount > 1" class="text-xs font-normal tabular-nums text-muted-foreground touch:text-sm">
                    <span aria-hidden="true">×{{ problem.visitCount }}</span><span class="sr-only">, recorded at {{ problem.visitCount }} visits</span>
                  </span>
                  <span v-if="problemInForm(problem, form.diagnoses)" class="sr-only">(already added)</span>
                </Button>
              </li>
            </ul>
            <Button
              v-if="history.problems.value.length > PROBLEM_QUICK_ADD_LIMIT"
              type="button"
              variant="ghost"
              size="sm"
              class="self-start touch:h-11 touch:text-sm"
              :aria-expanded="showAllProblems"
              @click="showAllProblems = !showAllProblems"
            >
              {{ showAllProblems ? 'Show fewer' : `Show all (${history.problems.value.length})` }}
            </Button>
          </div>
          <div
            v-for="(diagnosis, index) in form.diagnoses"
            :key="diagnosis.key"
            class="flex flex-col gap-2 border border-border bg-stripe p-2"
          >
            <div class="flex items-center justify-between">
              <p class="text-xs font-bold text-muted-foreground touch:text-sm">
                Diagnosis {{ index + 1 }}
              </p>
              <Button
                v-if="form.diagnoses.length > 1"
                variant="ghost"
                size="sm"
                class="text-destructive"
                :aria-label="`Remove diagnosis ${index + 1}`"
                @click="removeDiagnosis(index)"
              >
                <PhTrash aria-hidden="true" /> Remove
              </Button>
            </div>
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-[14rem_1fr]">
              <FormField v-slot="{ id, describedby, invalid }" label="Category" required :error="errors[`diagnoses.${index}.category`]">
                <NativeSelect
                  :id="id"
                  v-model="diagnosis.category"
                  data-diagnosis-category
                  :aria-describedby="describedby"
                  :aria-invalid="invalid || undefined"
                >
                  <NativeSelectOption value="">
                    Choose a category
                  </NativeSelectOption>
                  <NativeSelectOption v-for="option in DIAGNOSIS_CATEGORY_OPTIONS" :key="option.value" :value="option.value">
                    {{ option.label }}
                  </NativeSelectOption>
                </NativeSelect>
              </FormField>
              <FormField v-slot="{ id, describedby, invalid }" label="Details" required :error="errors[`diagnoses.${index}.details`]">
                <Textarea
                  :id="id"
                  v-model="diagnosis.details"
                  data-diagnosis-details
                  :rows="2"
                  placeholder="e.g. Upper respiratory tract infection"
                  :aria-describedby="describedby"
                  :aria-invalid="invalid || undefined"
                />
              </FormField>
            </div>
          </div>
          <Button variant="add" class="w-full" @click="addDiagnosis">
            <PhPlus aria-hidden="true" /> Add diagnosis
          </Button>
        </fieldset>

        <FormField v-slot="{ id }" label="Plan">
          <Textarea :id="id" v-model="form.treatmentPlan" :rows="3" placeholder="e.g. Rest and fluids, review in 1 week" />
        </FormField>

        <p v-if="isAmending" class="border border-border bg-stripe p-2 text-xs text-muted-foreground touch:text-sm">
          Medication orders for this consult are added, changed or cancelled under This visit's consults, not here. Its referral is not changed by amending.
        </p>

        <fieldset v-if="!isAmending" class="flex flex-col gap-2">
          <legend class="mb-1 text-xs font-semibold touch:text-sm">Medication orders</legend>
          <p v-if="!availability.data.value && availability.isError.value" class="text-xs text-destructive touch:text-sm" role="alert">
            {{ describeLoadError(availability.error.value, "Couldn't load the medication list.") }}
          </p>
          <div v-if="form.orders.length === 0">
            <Button variant="add" class="w-full" type="button" @click="addOrder">
              <PhPlus aria-hidden="true" /> Add Medication
            </Button>
          </div>
          <div
            v-for="(order, index) in form.orders"
            :key="order.key"
            class="flex flex-col gap-2 border border-border bg-stripe p-2"
          >
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-2">
                <p class="text-xs font-bold text-muted-foreground touch:text-sm">
                  Medication {{ index + 1 }}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                class="text-destructive"
                type="button"
                :aria-label="`Remove medication ${index + 1}`"
                @click="removeOrder(index)"
              >
                <PhTrash aria-hidden="true" /> Remove
              </Button>
            </div>
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_11rem]">
              <FormField v-slot="{ id: fieldId, describedby, invalid }" label="Medication (active ingredient)" required :error="errors[`orders.${index}.medicationActiveIngredientId`]">
                <IngredientPicker
                  :id="fieldId"
                  v-model="order.medicationActiveIngredientId"
                  :options="lineOptions[index] ?? []"
                  data-order-medication
                  :aria-describedby="describedby"
                  :aria-invalid="invalid || undefined"
                />
              </FormField>
              <FormField
                v-slot="{ id: fieldId, describedby, invalid }"
                label="Quantity"
                required
                :error="errors[`orders.${index}.quantity`] ?? liveQuantityError(index)"
                :hint="lineChoice(index) && !lineChoice(index)!.outOfStock ? `Up to ${formatQuantity(lineChoice(index)!.remaining, lineChoice(index)!.unit)}` : undefined"
              >
                <NumericInput
                  :id="fieldId"
                  v-model="order.quantity"
                  step="1"
                  min="1"
                  :max="lineChoice(index)?.remaining"
                  :unit="lineUnit(index)"
                  :aria-describedby="describedby"
                  :aria-invalid="invalid || undefined"
                />
              </FormField>
            </div>
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr]">
              <FormField v-slot="{ id: fieldId, describedby, invalid }" label="Dosage instructions" required :error="errors[`orders.${index}.dosageInstructions`]">
                <Input
                  :id="fieldId"
                  v-model="order.dosageInstructions"
                  placeholder="e.g. 1 tablet twice daily after meals"
                  :aria-describedby="describedby"
                  :aria-invalid="invalid || undefined"
                />
              </FormField>
              <FormField v-slot="{ id: fieldId }" label="Order remarks">
                <Input
                  :id="fieldId"
                  v-model="order.remarks"
                  placeholder="e.g. Patient prefers syrup"
                />
              </FormField>
            </div>
          </div>
          <Button v-if="form.orders.length > 0" variant="add" class="w-full" type="button" @click="addOrder">
            <PhPlus aria-hidden="true" /> Add Medication
          </Button>
        </fieldset>

        <fieldset v-if="!isAmending" class="flex flex-col gap-2">
          <legend class="mb-1 text-xs font-semibold touch:text-sm">
            Referral
          </legend>
          <div class="grid grid-cols-1 gap-2 sm:grid-cols-[14rem_1fr]">
            <FormField v-slot="{ id }" label="Referred for">
              <NativeSelect :id="id" v-model="form.referredFor">
                <NativeSelectOption
                  v-for="option in REFERRAL_CATEGORY_OPTIONS"
                  :key="option.value"
                  :value="option.value"
                >
                  {{ option.label }}
                </NativeSelectOption>
              </NativeSelect>
            </FormField>
            <FormField
              v-if="form.referredFor && form.referredFor !== 'Not Referred'"
              v-slot="{ id }"
              label="Referral notes"
            >
              <Textarea
                :id="id"
                v-model="form.referralNotes"
                :rows="2"
              />
            </FormField>
          </div>
          <div v-if="form.referredFor && form.referredFor !== 'Not Referred'" class="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_16rem]">
            <FormField
              v-slot="{ id, describedby, invalid }"
              label="Referral summary"
              :error="errors.referralSummary"
              :hint="`${(form.referralSummary ?? '').length}/${REFERRAL_SUMMARY_MAX_LENGTH}. Shown on the referral list and PDF.`"
            >
              <Input
                :id="id"
                v-model="form.referralSummary"
                :maxlength="REFERRAL_SUMMARY_MAX_LENGTH"
                placeholder="e.g. Suspected cardiac arrhythmia, needs ECG"
                :aria-describedby="describedby"
                :aria-invalid="invalid || undefined"
              />
            </FormField>
            <FormField
              v-slot="{ id, describedby, invalid }"
              label="Referral run"
              :error="errors.referralRunId"
              hint="Optional. You can also choose it later on the referral."
            >
              <ReferralRunSelect
                :id="id"
                v-model="form.referralRunId"
                :aria-describedby="describedby"
                :aria-invalid="invalid || undefined"
              />
            </FormField>
          </div>
        </fieldset>

        <FormField v-slot="{ id }" label="Remarks">
          <Textarea :id="id" v-model="form.remarks" :rows="2" />
        </FormField>
      </div>
    </AppPanel>
    <SaveBar v-if="!showChoice">
      <span v-if="isDirty" class="text-xs font-semibold text-warning touch:text-sm">Unsaved changes</span>
      <Button v-if="isAmending" variant="outline" :disabled="isSaving" @click="leaveAmend(true)">
        Cancel
      </Button>
      <Button type="submit" variant="success" :disabled="isSaving">
        <PhFloppyDisk aria-hidden="true" />
        {{ isSaving ? 'Saving…' : isAmending ? 'Save changes' : 'Save consult' }}
      </Button>
    </SaveBar>
    <UnsavedChangesDialog :guard="guard" what="the consult" />
  </form>
</template>
