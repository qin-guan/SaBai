<script setup lang="ts">
import { PhFloppyDisk, PhWarningOctagon } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import type { CreateReferralContext } from '~/offline/mutations/referrals'
import type { VisitConsult } from '~/offline/mutations/visitRecords'
import { REFERRAL_SUMMARY_MAX_LENGTH, REFERRAL_TYPE_OPTIONS, isConsultReferred } from '@/utils/referral'
import { runsToPick, todayIsoDate } from '@/utils/referralRun'

/**
 * Starts a referral from a consult that is already saved: the same type,
 * summary, notes and bus run the consult form asks for. The referral belongs
 * to that consult, and a consult saved as not referred is marked as referred
 * by it (the server does this). Works offline like the form.
 */
const props = defineProps<{
  consult: VisitConsult
  /** The patient and visit, so a referral made offline shows in the referral list at once. */
  context?: CreateReferralContext
}>()
const emit = defineEmits<{ close: [] }>()

const createReferral = useCreateReferral()
const { data: referralRuns } = useReferralRunsList()

const form = ref({ referredFor: '', referralSummary: '', referralNotes: '', referralRunId: '' })
const errors = ref<Record<string, string | null>>({})
const serverError = ref<string | null>(null)
const isPending = computed(() => createReferral.isPending.value)

const alreadyReferred = computed(() => isConsultReferred(props.consult.referredFor))

function validate() {
  const next: Record<string, string | null> = {}
  if (!form.value.referredFor) next.referredFor = 'Choose what the patient is referred for'
  if (form.value.referralSummary.trim().length > REFERRAL_SUMMARY_MAX_LENGTH)
    next.referralSummary = `Keep the summary to ${REFERRAL_SUMMARY_MAX_LENGTH} characters or fewer`
  // A run that has since stopped accepting referrals (or left) would make the server refuse the referral.
  if (form.value.referralRunId && referralRuns.value) {
    const today = todayIsoDate()
    const stillOpen = runsToPick(referralRuns.value.filter(r => r.date >= today)).some(r => r.id === form.value.referralRunId)
    if (!stillOpen) next.referralRunId = 'This run no longer takes referrals. Choose another run or leave it unscheduled.'
  }
  errors.value = next
  return Object.values(next).every(e => !e)
}

async function save() {
  if (isPending.value)
    return
  serverError.value = null
  if (!validate())
    return
  try {
    const outcome = await createReferral.mutateAsync({
      consultId: props.consult.id,
      visitId: props.consult.visitId,
      referredFor: form.value.referredFor,
      referralSummary: form.value.referralSummary || undefined,
      referralNotes: form.value.referralNotes || undefined,
      referralRunId: form.value.referralRunId || undefined,
      context: props.context,
    })
    notifySaved(outcome, 'Referral added.', 'referral.save')
    emit('close')
  }
  catch (error) {
    serverError.value = getApiErrorMessage(error, "Couldn't add the referral.")
  }
}

useSaveShortcut(save)
</script>

<template>
  <AppDialog
    title="Add referral"
    :description="`For the consult from ${formatVisitDate(props.consult.date)}${props.consult.doctorNickname ? ` (Dr. ${props.consult.doctorNickname})` : ''}.`"
    size="md"
    @close="emit('close')"
  >
    <form class="flex flex-col gap-3" novalidate aria-label="Add referral" @submit.prevent="save">
      <div
        v-if="serverError"
        class="flex items-start gap-1.5 border border-destructive/40 bg-destructive-subtle px-2 py-1.5 text-xs font-medium text-destructive touch:text-sm"
        role="alert"
      >
        <PhWarningOctagon class="mt-px size-3.5 shrink-0" aria-hidden="true" />
        {{ serverError }}
      </div>
      <p v-if="alreadyReferred" class="text-xs text-muted-foreground touch:text-sm">
        This consult already has a referral. This one is added beside it.
      </p>
      <div class="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-[14rem_1fr]">
        <FormField v-slot="{ id, describedby, invalid }" label="Referred for" required :error="errors.referredFor">
          <NativeSelect
            :id="id"
            v-model="form.referredFor"
            data-referral-type
            :aria-describedby="describedby"
            :aria-invalid="invalid || undefined"
          >
            <NativeSelectOption value="" disabled>
              Choose…
            </NativeSelectOption>
            <NativeSelectOption v-for="option in REFERRAL_TYPE_OPTIONS" :key="option.value" :value="option.value">
              {{ option.label }}
            </NativeSelectOption>
          </NativeSelect>
        </FormField>
        <FormField v-slot="{ id }" label="Referral notes">
          <Textarea :id="id" v-model="form.referralNotes" :rows="2" placeholder="Type any referral remarks here..." />
        </FormField>
      </div>
      <div class="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-[1fr_16rem]">
        <FormField
          v-slot="{ id, describedby, invalid }"
          label="Referral summary"
          :error="errors.referralSummary"
          :hint="`${form.referralSummary.length}/${REFERRAL_SUMMARY_MAX_LENGTH}. Shown on the referral list and PDF.`"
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
    </form>
    <template #footer>
      <span class="mr-auto hidden text-xs text-muted-foreground kb:inline touch:text-sm">
        <ShortcutHint keys="Ctrl+S" /> save · <ShortcutHint keys="Esc" /> close
      </span>
      <Button variant="outline" @click="emit('close')">
        Close
      </Button>
      <Button variant="success" :disabled="isPending" @click="save">
        <PhFloppyDisk aria-hidden="true" />
        {{ isPending ? 'Saving…' : 'Add referral' }}
      </Button>
    </template>
  </AppDialog>
</template>
