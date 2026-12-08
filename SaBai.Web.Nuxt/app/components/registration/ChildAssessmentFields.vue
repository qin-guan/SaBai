<script setup lang="ts">
import { Input } from '@/components/ui/input'
import { YES_NO_TEXT_OPTIONS, type ChildVitalsValues } from '~/utils/childVitals'

/** The child health assessment (pallor, scoliosis and the examination findings), recorded at registration. */
const model = defineModel<ChildVitalsValues>({ required: true })

const pallorLabelId = useId()

const CHILD_FINDINGS = [
  { key: 'grossMotor', label: 'Gross Motor' },
  { key: 'redReflex', label: 'Red Reflex' },
  { key: 'oralCavity', label: 'Oral Cavity' },
  { key: 'heart', label: 'Heart' },
  { key: 'abdomen', label: 'Abdomen' },
  { key: 'lungs', label: 'Lungs' },
  { key: 'hernialOrifices', label: 'Hernial Orifices' },
] as const
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="flex flex-col gap-1">
      <span :id="pallorLabelId" class="text-xs font-semibold touch:text-sm">Pallor present?</span>
      <ChoiceGroup v-model="model.pallor" :labelledby="pallorLabelId" size="default" :options="YES_NO_TEXT_OPTIONS" />
    </div>
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <FormField v-slot="{ id }" label="Scoliosis" hint="e.g. None, or the curve seen">
        <Input :id="id" v-model="model.scoliosis" />
      </FormField>
      <FormField v-for="finding in CHILD_FINDINGS" :key="finding.key" v-slot="{ id }" :label="finding.label">
        <Input :id="id" v-model="model[finding.key]" />
      </FormField>
    </div>
  </div>
</template>
