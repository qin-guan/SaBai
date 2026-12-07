<script setup lang="ts">
import { PhFloppyDisk } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { ReferralRun } from '@/composables/useReferralRuns'
import { formatRunLabel, todayIsoDate, toTimeInputValue } from '@/utils/referralRun'

/**
 * Creates a run, or edits one's date, time and whether it takes new referrals.
 * A run may keep a past date but cannot be given one (the server says so too).
 */
const props = defineProps<{ run: ReferralRun | null }>()
const emit = defineEmits<{ close: [] }>()

const isEditing = computed(() => !!props.run)

const form = ref({
  date: props.run?.date ?? '',
  time: props.run ? toTimeInputValue(props.run.time) : '09:00',
  isAcceptingNewReferrals: props.run?.isAcceptingNewReferrals ?? true,
})
const errors = ref<{ date?: string, time?: string }>({})
const formEl = ref<HTMLFormElement>()

const createRun = useCreateReferralRun()
const updateRun = useUpdateReferralRunDetails()
const saving = computed(() => createRun.isPending.value || updateRun.isPending.value)

async function submit() {
  if (saving.value)
    return
  errors.value = {}
  if (!form.value.date)
    errors.value.date = 'Choose the date of the run.'
  else if (form.value.date !== props.run?.date && form.value.date < todayIsoDate())
    errors.value.date = 'A run cannot be on a day that has already passed.'
  if (!form.value.time)
    errors.value.time = 'Choose the time the run leaves.'
  if (errors.value.date || errors.value.time) {
    await nextTick()
    focusFirstInvalid(formEl.value)
    return
  }

  try {
    if (props.run)
      notifySaved(await updateRun.mutateAsync({ id: props.run.id, ...form.value }), 'Referral run updated')
    else
      notifySaved(await createRun.mutateAsync(form.value), 'Referral run created')
    emit('close')
  }
  catch (err) {
    toast.error(getApiErrorMessage(err, isEditing.value ? 'Unable to update the run.' : 'Unable to create the run.'))
  }
}

useSaveShortcut(submit)
</script>

<template>
  <AppDialog :title="props.run ? `Edit run ${formatRunLabel(props.run)}` : 'New referral run'" size="sm" @close="emit('close')">
    <form id="referral-run-form" ref="formEl" novalidate class="flex flex-col gap-3" @submit.prevent="submit">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormField v-slot="{ id, describedby, invalid }" label="Date" required :error="errors.date">
          <Input
            :id="id"
            v-model="form.date"
            type="date"
            :aria-describedby="describedby"
            :aria-invalid="invalid || undefined"
          />
        </FormField>
        <FormField v-slot="{ id, describedby, invalid }" label="Leaves at" required :error="errors.time">
          <Input
            :id="id"
            v-model="form.time"
            type="time"
            :aria-describedby="describedby"
            :aria-invalid="invalid || undefined"
          />
        </FormField>
      </div>
      <div class="flex items-center gap-2 pt-1">
        <Checkbox
          id="run-accepting"
          :model-value="form.isAcceptingNewReferrals"
          @update:model-value="(v) => { form.isAcceptingNewReferrals = v === true }"
        />
        <Label for="run-accepting" class="text-xs font-semibold">
          Accepting new referrals
        </Label>
      </div>
    </form>

    <template #footer>
      <Button variant="outline" @click="emit('close')">
        Cancel
      </Button>
      <Button type="submit" form="referral-run-form" variant="success" :disabled="saving">
        <PhFloppyDisk aria-hidden="true" /> {{ saving ? 'Saving…' : 'Save' }}
      </Button>
    </template>
  </AppDialog>
</template>
