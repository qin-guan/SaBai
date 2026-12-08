<script setup lang="ts">
import { computed, ref, type ObjectDirective } from 'vue'
import { FormProvider, useForm, zodResolver, type SubmitHandler } from '~/classic/lib/form'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import toast from '~/classic/lib/toast'
import {
  saBaiAPIEndpointsReferralRunsDeleteDeleteEndpointMutationOptions,
  saBaiAPIEndpointsReferralRunsListGetEndpointQueryKey,
  saBaiAPIEndpointsReferralRunsUpdatePutEndpointMutationOptions,
} from '#classic/sdk-hooks'
import TableRow from '~/classic/components/TableRow.vue'
import TableCell from '~/classic/components/TableCell.vue'
import RHFInput from '~/classic/components/interactive/RHF/RHFInput.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import {
  formatRunDate,
  formatRunTime,
  toApiTime,
  toTimeInputValue,
} from '~/classic/lib/utils/referralRun'
import { editRunFormSchema, type EditRunFormFields } from '~/classic/lib/validation/referralRuns'
import DeleteRunModal from './DeleteRunModal.vue'

/**
 * One run in the settings table. The "Active" checkbox (accepting new
 * referrals) saves as soon as it is toggled; Edit changes the date and time;
 * Delete removes a run that has no referrals scheduled on it.
 */
// React: `RunRow(run: ReferralRun)`, called as `<RunRow {...run} />`. The
// fields of a run the row does not use are not props (and must not land on the
// `<tr>` as attributes).
defineOptions({ inheritAttrs: false })

const run = defineProps<{
  id: string
  date: string
  time: string
  isAcceptingNewReferrals: boolean
  referralCount: number
}>()

// A controlled checkbox as React renders it: the `checked` attribute reflects
// the value at mount only, afterwards only the property follows the state.
const vChecked: ObjectDirective<HTMLInputElement, boolean> = {
  created(el, { value }) {
    el.defaultChecked = value
    el.checked = value
  },
  updated(el, { value }) {
    el.checked = value
  },
}

const isEditing = ref(false)
const isDeleting = ref(false)

const label = computed(() => `${formatRunDate(run.date)} ${formatRunTime(run.time)}`)

const form = useForm<EditRunFormFields>(() => ({
  resolver: zodResolver(editRunFormSchema(run.date)),
  values: {
    date: run.date,
    time: toTimeInputValue(run.time),
    isAcceptingNewReferrals: run.isAcceptingNewReferrals,
  },
}))

const queryClient = useQueryClient()
const invalidateList = () =>
  queryClient.invalidateQueries({
    queryKey: saBaiAPIEndpointsReferralRunsListGetEndpointQueryKey(),
  })

const updateMutation = useMutation({
  ...saBaiAPIEndpointsReferralRunsUpdatePutEndpointMutationOptions(apiConfig),
  onSuccess: () => {
    toast.success('Successfully updated!')
    invalidateList()
    isEditing.value = false
  },
  // 400 for a past date, 409 for a duplicate date and time.
  onError: (err) => toast.error(getApiErrorMessage(err, 'An error has occurred.')),
})

const deleteMutation = useMutation({
  ...saBaiAPIEndpointsReferralRunsDeleteDeleteEndpointMutationOptions(apiConfig),
  onSuccess: () => {
    toast.success('Successfully deleted.')
    invalidateList()
    isDeleting.value = false
  },
  // 409 when referrals are still scheduled on the run: show the API's message.
  onError: (err) => {
    toast.error(getApiErrorMessage(err, 'Unable to delete referral run.'))
    isDeleting.value = false
  },
})
const { isPending: isDeletePending } = deleteMutation

const save = (values: EditRunFormFields) =>
  updateMutation.mutate({
    path: { id: run.id },
    body: {
      date: values.date,
      time: toApiTime(values.time),
      isAcceptingNewReferrals: values.isAcceptingNewReferrals,
    },
  })

const cancelEdit = () => {
  form.reset()
  isEditing.value = false
}

const handleSubmit: SubmitHandler<EditRunFormFields> = (data) => {
  if (
    data.date === run.date &&
    data.time === toTimeInputValue(run.time) &&
    data.isAcceptingNewReferrals === run.isAcceptingNewReferrals
  ) {
    toast.error('No form field changed!')
    return
  }
  save(data)
}

const { isPending: isSaving } = updateMutation

// The read-only row's checkbox is controlled by the saved run: it shows the
// new state only once the list has been fetched again.
const onActiveChange = (e: Event) => {
  const input = e.target as HTMLInputElement
  const checked = input.checked
  input.checked = run.isAcceptingNewReferrals
  save({
    date: run.date,
    time: toTimeInputValue(run.time),
    isAcceptingNewReferrals: checked,
  })
}
</script>

<template>
  <TableRow>
    <!-- The editing cells sit under FormProvider and the read-only ones under a
         fragment, so the whole row is swapped rather than reusing one checkbox
         as both controlled and registered. -->
    <FormProvider v-if="isEditing" v-bind="form">
      <TableCell>
        <RHFInput
          name="date"
          label=""
          type="date"
          :aria-label="`${label} date`"
          className="text-sm font-medium text-slate-900"
        />
      </TableCell>
      <TableCell>
        <RHFInput
          name="time"
          label=""
          type="time"
          :aria-label="`${label} time`"
          className="text-sm font-medium text-slate-900"
        />
      </TableCell>
      <TableCell>
        <input
          type="checkbox"
          :aria-label="`${label} accepts new referrals`"
          class="h-4 w-4 cursor-pointer accent-blue-500"
          v-bind="form.register('isAcceptingNewReferrals')"
        />
      </TableCell>
      <TableCell>
        <span class="text-sm text-slate-600">{{ run.referralCount }}</span>
      </TableCell>
      <TableCell>
        <div class="flex gap-2">
          <Button
            colour="emerald"
            :disabled="isSaving"
            :onClick="() => form.handleSubmit(handleSubmit)()"
            :title="isSaving ? 'Saving...' : 'Save'"
          />
          <Button colour="red" :onClick="cancelEdit" title="Cancel" />
        </div>
      </TableCell>
    </FormProvider>
    <template v-else>
      <TableCell>
        <span class="text-sm font-medium text-slate-900">{{ formatRunDate(run.date) }}</span>
      </TableCell>
      <TableCell>
        <span class="text-sm font-medium text-slate-900">{{ formatRunTime(run.time) }}</span>
      </TableCell>
      <TableCell>
        <input
          type="checkbox"
          :aria-label="`${label} accepts new referrals`"
          v-checked="run.isAcceptingNewReferrals"
          :disabled="isSaving"
          class="h-4 w-4 cursor-pointer accent-blue-500"
          @change="onActiveChange"
        />
      </TableCell>
      <TableCell>
        <span class="text-sm text-slate-600">{{ run.referralCount }}</span>
      </TableCell>
      <TableCell>
        <div class="flex gap-2">
          <Button colour="emerald" :onClick="() => (isEditing = true)" title="Edit" />
          <Button colour="red" :onClick="() => (isDeleting = true)" title="Delete" />
          <DeleteRunModal
            v-if="isDeleting"
            :run="run"
            :isDeleting="isDeletePending"
            :onCancel="() => (isDeleting = false)"
            :onConfirm="() => deleteMutation.mutate({ path: { id: run.id } })"
          />
        </div>
      </TableCell>
    </template>
  </TableRow>
</template>
