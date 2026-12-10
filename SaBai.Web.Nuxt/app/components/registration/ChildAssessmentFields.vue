<script setup lang="ts">
import { Input } from '@/components/ui/input'
import { YES_NO_TEXT_OPTIONS, type ChildVitalsValues } from '~/utils/childVitals'

/** The child health assessment (pallor, scoliosis and the examination findings), recorded at registration. */
const model = defineModel<ChildVitalsValues>({ required: true })

const CHILD_FINDINGS = [
  { key: 'grossMotor', label: 'Gross motor' },
  { key: 'redReflex', label: 'Red reflex' },
  { key: 'oralCavity', label: 'Oral cavity' },
  { key: 'heart', label: 'Heart' },
  { key: 'abdomen', label: 'Abdomen' },
  { key: 'lungs', label: 'Lungs' },
  { key: 'hernialOrifices', label: 'Hernial orifices' },
] as const
</script>

<template>
  <div class="flex flex-col gap-3">
    <ChoiceField v-slot="{ labelledby }" label="Pallor present?">
      <ChoiceGroup v-model="model.pallor" :labelledby="labelledby" size="default" :options="YES_NO_TEXT_OPTIONS" />
    </ChoiceField>
    <div class="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
      <FormField v-slot="{ id }" label="Scoliosis" hint="e.g. None, or the curve seen">
        <Input :id="id" v-model="model.scoliosis" />
      </FormField>
      <FormField v-for="finding in CHILD_FINDINGS" :key="finding.key" v-slot="{ id }" :label="finding.label">
        <Input :id="id" v-model="model[finding.key]" />
      </FormField>
    </div>
  </div>
</template>
