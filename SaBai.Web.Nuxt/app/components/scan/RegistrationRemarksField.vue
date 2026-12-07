<script setup lang="ts">
import { Textarea } from '@/components/ui/textarea'
import { REGISTRATION_REMARKS_MAX_LENGTH } from '~/utils/registrationRemarks'

/**
 * Optional free-text notes from registration / check-in, stored on the visit.
 * Used by the new-patient form and the visit start flows.
 */
const model = defineModel<string>({ required: true })
withDefaults(defineProps<{ disabled?: boolean, rows?: number }>(), { disabled: false, rows: 3 })
</script>

<template>
  <FormField
    v-slot="{ id, describedby }"
    label="Registration remarks"
    :hint="`${model.length}/${REGISTRATION_REMARKS_MAX_LENGTH}. Optional notes from registration, saved on this visit.`"
  >
    <Textarea
      :id="id"
      v-model="model"
      :rows="rows"
      :disabled="disabled"
      :maxlength="REGISTRATION_REMARKS_MAX_LENGTH"
      :aria-describedby="describedby"
      placeholder="Optional notes from registration"
    />
  </FormField>
</template>
