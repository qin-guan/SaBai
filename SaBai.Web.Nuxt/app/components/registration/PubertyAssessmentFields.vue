<script setup lang="ts">
import { Textarea } from '@/components/ui/textarea'
import { pubertySignsFor, YES_NO_TEXT_OPTIONS, type PubertySign, type PubertyValues } from '~/utils/childVitals'

/** The puberty assessment: the signs for the patient's gender, the age each started, and notes. */
const model = defineModel<PubertyValues>({ required: true })
const props = defineProps<{
  gender: 'male' | 'female'
  errors?: Partial<Record<`${PubertySign}Age`, string>>
}>()

const signs = computed(() => pubertySignsFor(props.gender))
const labelIds = Object.fromEntries(
  (['pubarche', 'thelarche', 'menarche', 'voiceChange', 'testicularGrowth'] as const).map(sign => [sign, useId()]),
) as Record<PubertySign, string>
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div v-for="item in signs" :key="item.sign" class="flex flex-col gap-1">
        <span :id="labelIds[item.sign]" class="text-xs font-semibold touch:text-sm">{{ item.label }}</span>
        <ChoiceGroup v-model="model[item.sign]" :labelledby="labelIds[item.sign]" size="default" :options="YES_NO_TEXT_OPTIONS" />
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
    <FormField v-slot="{ id }" label="Additional notes">
      <Textarea :id="id" v-model="model.additionalNotes" :rows="2" />
    </FormField>
  </div>
</template>
