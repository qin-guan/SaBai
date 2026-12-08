<script lang="ts">
import type { z } from 'zod'
import type { RadioOption } from '~/classic/components/interactive/RHF/types'
import {
  BROADCAST_BODY_MAX_LENGTH,
  BROADCAST_SEVERITIES,
  BROADCAST_SEVERITY_LABELS,
  BROADCAST_TITLE_MAX_LENGTH,
  type BroadcastSeverity,
} from '~/classic/lib/constants/broadcasts'
import { sendBroadcastSchema, type SendBroadcastInput } from '~/classic/lib/validation/broadcasts'

type SendBroadcastOutput = z.output<typeof sendBroadcastSchema>

const DEFAULT_VALUES: SendBroadcastInput = {
  title: '',
  body: '',
  severity: 'info',
}

const SEVERITY_OPTIONS: RadioOption<BroadcastSeverity>[] = BROADCAST_SEVERITIES.map(
  (severity) => ({
    label: BROADCAST_SEVERITY_LABELS[severity],
    value: severity,
  }),
)
</script>

<script setup lang="ts">
import { computed } from 'vue'
import { FormProvider, useForm, zodResolver, type SubmitHandler } from '~/classic/lib/form'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import toast from '~/classic/lib/toast'
import {
  saBaiAPIEndpointsBroadcastsCreatePostEndpointMutationOptions,
  saBaiAPIEndpointsBroadcastsListGetEndpointQueryKey,
  saBaiAPIEndpointsBroadcastsPublishPostEndpointMutationOptions,
} from '#classic/sdk-hooks'
import { apiConfig } from '~/classic/lib/api/config'
import { getApiErrorMessage } from '~/classic/lib/api/errors'
import RHFInput from '~/classic/components/interactive/RHF/RHFInput.vue'
import RHFTextArea from '~/classic/components/interactive/RHF/RHFTextArea.vue'
import RHFRadio from '~/classic/components/interactive/RHF/RHFRadio.vue'
import Button from '~/classic/components/interactive/Button/Button.vue'

const form = useForm<SendBroadcastInput, unknown, SendBroadcastOutput>({
  resolver: zodResolver(sendBroadcastSchema),
  defaultValues: DEFAULT_VALUES,
})

const queryClient = useQueryClient()

const createMutation = useMutation(
  saBaiAPIEndpointsBroadcastsCreatePostEndpointMutationOptions(apiConfig),
)
const publishMutation = useMutation(
  saBaiAPIEndpointsBroadcastsPublishPostEndpointMutationOptions(apiConfig),
)
const isSending = computed(
  () => createMutation.isPending.value || publishMutation.isPending.value,
)

// The API stores a broadcast first and publishes it (live event and push) in
// a second call, so sending is create followed by publish.
const handleSubmit: SubmitHandler<SendBroadcastOutput> = async (data) => {
  try {
    const created = await createMutation.mutateAsync({ body: data })
    await publishMutation.mutateAsync({ path: { id: created.id } })
    toast.success('Broadcast sent!')
    form.reset()
  } catch (err) {
    // Keep the form values so the sender can retry.
    console.error(err)
    toast.error(getApiErrorMessage(err, 'Failed to send broadcast.'))
  } finally {
    queryClient.invalidateQueries({
      queryKey: saBaiAPIEndpointsBroadcastsListGetEndpointQueryKey(),
    })
  }
}

const submit = form.handleSubmit(handleSubmit)
</script>

<template>
  <FormProvider v-bind="form">
    <form class="flex flex-col gap-4" novalidate @submit="submit">
      <RHFInput
        name="title"
        label="Title"
        type="text"
        isRequired
        :maxlength="BROADCAST_TITLE_MAX_LENGTH"
        placeholder="e.g. Paracetamol stock running low"
      />
      <RHFTextArea
        name="body"
        label="Message"
        isRequired
        :rows="4"
        :maxlength="BROADCAST_BODY_MAX_LENGTH"
        placeholder="e.g. To those doing consults: please dispense paracetamol conservatively (max 10 tablets per patient)."
      />
      <RHFRadio
        name="severity"
        label="Severity"
        :radioOptions="SEVERITY_OPTIONS"
        inline
        isRequired
      />
      <Button
        colour="emerald"
        type="submit"
        className="self-end"
        :title="isSending ? 'Sending...' : 'Send broadcast'"
        :loading="isSending"
      />
    </form>
  </FormProvider>
</template>
