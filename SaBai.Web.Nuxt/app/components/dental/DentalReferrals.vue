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
const ids = { referredFor: useId(), priority: useId() }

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
    <p v-if="!props.dentalConsultId" class="text-xs text-muted-foreground touch:text-sm">
      Save the dental consult first, then add referrals.
    </p>

    <template v-else>
      <p v-if="isLoading" class="text-xs text-muted-foreground touch:text-sm">
        Loading referrals…
      </p>
      <p v-else-if="!referrals?.length && editing !== 'new'" class="text-xs text-muted-foreground touch:text-sm">
        No referrals for this visit.
      </p>

      <ul v-if="referrals?.length" class="flex flex-col divide-y divide-border border border-border" aria-label="Dental referrals">
        <li v-for="referral in referrals" :key="referral.id" class="flex flex-col gap-1 px-3 py-2">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span class="text-sm font-bold text-chrome touch:text-base">{{ referral.referredFor }}</span>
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

      <div v-if="editing" class="flex flex-col gap-3 border border-border bg-band p-3" role="group" :aria-label="editing === 'new' ? 'New dental referral' : 'Edit dental referral'">
        <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div class="flex flex-col gap-1">
            <span :id="ids.referredFor" class="text-xs font-semibold touch:text-sm">Referred for</span>
            <ChoiceGroup v-model="draft.referredFor" class="max-w-full" :labelledby="ids.referredFor" :options="REFERRED_FOR" :invalid="!!error" />
            <p v-if="error" class="text-xs text-destructive" role="alert">
              {{ error }}
            </p>
          </div>
          <div class="flex flex-col gap-1">
            <span :id="ids.priority" class="text-xs font-semibold touch:text-sm">Priority</span>
            <ChoiceGroup v-model="draft.priority" class="max-w-full" :labelledby="ids.priority" :options="REFERRAL_PRIORITY" />
          </div>
          <FormField v-slot="{ id }" label="Referral notes" class="md:col-span-2">
            <Textarea :id="id" v-model="draft.referralNotes" :rows="4" class="w-full" placeholder="e.g. Deep caries, needs restorative treatment" />
          </FormField>
          <FormField v-slot="{ id }" label="Recommended facility" class="md:col-span-2">
            <Input :id="id" v-model="draft.recommendedFacility" placeholder="e.g. Provincial Dental Clinic" />
          </FormField>
        </div>
        <div class="flex gap-2">
          <Button type="button" variant="success" :disabled="saving" @click="save">
            {{ saving ? 'Saving…' : editing === 'new' ? 'Add referral' : 'Save referral' }}
          </Button>
          <Button type="button" variant="outline" :disabled="saving" @click="cancel">
            Cancel
          </Button>
        </div>
      </div>

      <Button v-else variant="add" class="w-full" @click="startAdd">
        <PhPlus aria-hidden="true" /> Add referral
      </Button>
    </template>
  </div>
</template>
