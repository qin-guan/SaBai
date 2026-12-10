<script setup lang="ts">
import { PhPencilSimple, PhPlus } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import type { SaBaiAPIDomainReferralPriorityKey } from '@sabai/sdk/types'
import type { ConsultReferral } from '~/offline/mutations/referrals'
import { REFERRAL_PRIORITY, REFERRED_FOR } from '~/utils/dental'
import { REFERRAL_PRIORITY_LABELS, REFERRAL_STATE_LABELS, referralPriorityBadgeClass, referralStateBadgeClass } from '~/utils/referral'

/**
 * The visit's dental referrals: listed, added and edited here. A dental
 * referral is an ordinary referral (it appears on the referrals page for the PN
 * team); the dental consult has to be saved first because the referral belongs
 * to it. Adding and editing work offline like the form itself.
 */
const props = defineProps<{
  visitId: string
  /** The saved dental consult's id; none until the consultation is saved. */
  dentalConsultId?: string
  patientId?: string
  patientName?: string
}>()

const { data: referrals, isLoading } = useDentalReferrals(() => props.visitId, { enabled: () => !!props.dentalConsultId })
const create = useCreateReferral()
const update = useUpdateReferralDetails()

interface Draft {
  referredFor: string
  priority: string
  referralNotes: string
  recommendedFacility: string
}
const emptyDraft = (): Draft => ({ referredFor: '', priority: '', referralNotes: '', recommendedFacility: '' })

/** `'new'` while adding, a referral id while editing, null when the editor is closed. */
const editing = ref<string | null>(null)
const draft = ref<Draft>(emptyDraft())
const error = ref<string | null>(null)
const saving = computed(() => create.isPending.value || update.isPending.value)

const priorityOf = (value: string) => (value || null) as SaBaiAPIDomainReferralPriorityKey | null

function startAdd() {
  draft.value = emptyDraft()
  error.value = null
  editing.value = 'new'
}

function startEdit(referral: ConsultReferral) {
  draft.value = {
    referredFor: referral.referredFor,
    priority: referral.priority ?? '',
    referralNotes: referral.referralNotes ?? '',
    recommendedFacility: referral.recommendedFacility ?? '',
  }
  error.value = null
  editing.value = referral.id
}

function cancel() {
  editing.value = null
  error.value = null
}

async function save() {
  if (saving.value || !editing.value)
    return
  const values = draft.value
  if (!values.referredFor.trim()) {
    error.value = 'Choose or enter what the patient is referred for.'
    return
  }
  error.value = null
  try {
    if (editing.value === 'new') {
      if (!props.dentalConsultId)
        return
      const outcome = await create.mutateAsync({
        dentalConsultId: props.dentalConsultId,
        visitId: props.visitId,
        referredFor: values.referredFor,
        priority: priorityOf(values.priority),
        referralNotes: values.referralNotes,
        recommendedFacility: values.recommendedFacility,
      })
      notifySaved(outcome, 'Dental referral saved.', 'referral.save')
    }
    else {
      const outcome = await update.mutateAsync({
        id: editing.value,
        patientName: props.patientName,
        referredFor: values.referredFor,
        priority: priorityOf(values.priority),
        referralNotes: values.referralNotes,
        recommendedFacility: values.recommendedFacility,
      })
      notifySaved(outcome, 'Dental referral updated.')
    }
    editing.value = null
  }
  catch (e) {
    toast.error(getApiErrorMessage(e, "Couldn't save the dental referral."))
  }
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <StateMessage v-if="!props.dentalConsultId" message="Save the dental consult first, then add referrals." class="px-0! py-0!" />

    <template v-else>
      <StateMessage v-if="isLoading" kind="loading" message="Loading referrals…" class="px-0! py-0!" />
      <StateMessage v-else-if="!referrals?.length && editing !== 'new'" message="No referrals for this visit." class="px-0! py-0!" />

      <ul v-if="referrals?.length" class="flex flex-col divide-y divide-border border border-border" aria-label="Dental referrals">
        <li v-for="referral in referrals" :key="referral.id" class="flex flex-col gap-1 px-3 py-2">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span class="text-sm font-bold text-foreground">{{ referral.referredFor }}</span>
            <Badge v-if="referral.priority" variant="outline" :class="referralPriorityBadgeClass(referral.priority)">
              {{ REFERRAL_PRIORITY_LABELS[referral.priority] ?? referral.priority }}
            </Badge>
            <Badge variant="outline" :class="referralStateBadgeClass(referral.referralState)">
              {{ REFERRAL_STATE_LABELS[referral.referralState] ?? referral.referralState }}
            </Badge>
            <Button
              variant="outline"
              size="sm"
              class="ml-auto"
              :disabled="saving || editing === referral.id"
              :aria-label="`Edit referral for ${referral.referredFor}`"
              @click="startEdit(referral)"
            >
              <PhPencilSimple aria-hidden="true" /> Edit
            </Button>
          </div>
          <p v-if="referral.referralNotes" class="text-xs whitespace-pre-wrap break-words touch:text-sm">
            {{ referral.referralNotes }}
          </p>
          <p v-if="referral.recommendedFacility" class="text-xs text-muted-foreground touch:text-sm">
            Recommended facility: <span class="text-foreground">{{ referral.recommendedFacility }}</span>
          </p>
        </li>
      </ul>

      <!-- The editor is a repeated-item box like the consult form's diagnoses (band blue is kept for headers). -->
      <div v-if="editing" class="flex flex-col gap-3 border border-border bg-stripe p-3" role="group" :aria-label="editing === 'new' ? 'New dental referral' : 'Edit dental referral'">
        <p class="text-xs font-bold text-foreground touch:text-sm" aria-hidden="true">
          {{ editing === 'new' ? 'New referral' : 'Edit referral' }}
        </p>
        <div class="grid grid-cols-1 gap-x-4 gap-y-3 md:grid-cols-2">
          <ChoiceField v-slot="{ labelledby, describedby, invalid }" label="Referred for" :error="error">
            <ChoiceGroup v-model="draft.referredFor" class="max-w-full" :labelledby="labelledby" :aria-describedby="describedby" :options="REFERRED_FOR" :invalid="invalid" />
          </ChoiceField>
          <ChoiceField v-slot="{ labelledby }" label="Priority">
            <ChoiceGroup v-model="draft.priority" class="max-w-full" :labelledby="labelledby" :options="REFERRAL_PRIORITY" />
          </ChoiceField>
          <FormField v-slot="{ id }" label="Referral notes" class="md:col-span-2">
            <Textarea :id="id" v-model="draft.referralNotes" :rows="4" class="w-full" placeholder="e.g. Deep caries, needs restorative treatment" />
          </FormField>
          <FormField v-slot="{ id }" label="Recommended facility" class="md:col-span-2">
            <Input :id="id" v-model="draft.recommendedFacility" placeholder="e.g. Provincial Dental Clinic" />
          </FormField>
        </div>
        <!-- Saves this referral straight away; solid blue, so it does not look like the green Save of the whole consult. -->
        <div class="flex flex-wrap gap-2">
          <Button type="button" :disabled="saving" @click="save">
            {{ saving ? 'Saving…' : editing === 'new' ? 'Add referral' : 'Save referral' }}
          </Button>
          <Button type="button" variant="outline" :disabled="saving" @click="cancel">
            Cancel
          </Button>
        </div>
      </div>

      <!-- Full width on phones (easy to hit); its own width above, so it does not read as a section band. -->
      <Button v-else variant="add" class="w-full sm:w-auto sm:self-start" @click="startAdd">
        <PhPlus aria-hidden="true" /> Add referral
      </Button>
    </template>
  </div>
</template>
