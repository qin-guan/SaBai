<script setup lang="ts">
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { YES_NO_TEXT_OPTIONS } from '~/utils/childVitals'
import {
  registrationPubertySigns,
  type PatientRegistrationValues,
  type RegistrationAgeKey,
  type RegistrationScreening,
} from '~/utils/patientRegistration'
import { REGISTRATION_REMARKS_MAX_LENGTH } from '~/utils/registrationRemarks'

/**
 * The registration details of "Edit Patient Details" (kept on the patient's
 * earliest visit): remarks for everyone, scoliosis and pallor for a patient
 * under 18, and for one aged 18 or under the puberty milestones of their gender
 * with the age they began.
 */
const model = defineModel<PatientRegistrationValues>({ required: true })
const props = defineProps<{
  gender: string
  screening: RegistrationScreening
  errors?: Partial<Record<RegistrationAgeKey, string>>
}>()

const signs = computed(() => registrationPubertySigns(props.gender))
const pallorLabelId = useId()
const signLabelIds = Object.fromEntries(
  (['voiceChange', 'pubarche', 'menarche', 'thelarche'] as const).map(sign => [sign, useId()]),
) as Record<'voiceChange' | 'pubarche' | 'menarche' | 'thelarche', string>
</script>

<template>
  <div class="flex flex-col gap-3">
    <FormField
      v-slot="{ id, describedby }"
      label="Registration remarks"
      :hint="`${model.registrationRemarks.length}/${REGISTRATION_REMARKS_MAX_LENGTH}. Optional. Saved on the patient's first visit.`"
    >
      <Textarea
        :id="id"
        v-model="model.registrationRemarks"
        :rows="3"
        :maxlength="REGISTRATION_REMARKS_MAX_LENGTH"
        :aria-describedby="describedby"
        placeholder="e.g. Came with grandmother"
      />
    </FormField>

    <div v-if="props.screening.childVitals" class="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div class="flex min-w-0 flex-col gap-1.5">
        <span :id="pallorLabelId" class="text-xs font-semibold touch:text-sm">Pallor present?</span>
        <ChoiceGroup v-model="model.pallor" :labelledby="pallorLabelId" size="default" :options="YES_NO_TEXT_OPTIONS" />
      </div>
      <FormField v-slot="{ id }" label="Scoliosis" hint="e.g. None, or the curve seen">
        <Input :id="id" v-model="model.scoliosis" />
      </FormField>
    </div>

    <template v-if="props.screening.puberty">
      <div v-if="signs.length" class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div v-for="item in signs" :key="item.sign" class="flex min-w-0 flex-col gap-1.5">
          <span :id="signLabelIds[item.sign]" class="text-xs font-semibold touch:text-sm">{{ item.label }}</span>
          <ChoiceGroup v-model="model[item.sign]" :labelledby="signLabelIds[item.sign]" size="default" :options="YES_NO_TEXT_OPTIONS" />
          <FormField
            v-if="model[item.sign] === 'true'"
            v-slot="{ id, describedby, invalid }"
            label="Age it started (years)"
            :error="props.errors?.[`${item.sign}Age`]"
          >
            <NumericInput
              :id="id"
              v-model="model[`${item.sign}Age`]"
              unit="yrs"
              :aria-describedby="describedby"
              :aria-invalid="invalid || undefined"
            />
          </FormField>
        </div>
      </div>
      <p v-else class="text-xs text-muted-foreground touch:text-sm">
        Choose the patient's gender to record puberty.
      </p>
    </template>
  </div>
</template>
