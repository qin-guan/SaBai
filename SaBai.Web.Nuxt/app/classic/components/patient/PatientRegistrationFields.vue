<script setup lang="ts">
import RHFTextArea from '~/classic/components/interactive/RHF/RHFTextArea.vue'
import { REGISTRATION_REMARKS_MAX_LENGTH } from '~/classic/lib/constants/registration'
import ChildRegistrationFields from '~/classic/components/patient/ChildRegistrationFields.vue'

/**
 * Registration remarks for everyone; scoliosis, pallor and the puberty
 * milestones of the patient's gender (with ages) only at 18 or under. Rendered inside
 * the edit form's `FormProvider`, which also holds `dateOfBirth` and `gender`.
 */
</script>

<template>
  <div class="space-y-4 border-t border-slate-100 pt-6">
    <RHFTextArea
      name="registrationRemarks"
      label="Registration Remarks"
      :textAreaRows="3"
      :maxLength="REGISTRATION_REMARKS_MAX_LENGTH"
    />
    <ChildRegistrationFields />
  </div>
</template>
