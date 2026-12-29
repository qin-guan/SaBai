<script setup lang="ts">
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'

import type { PatientFormValues } from '~/utils/patientForm'

/** Patient demographic fields shared by registration and "Edit Patient Details". */
const model = defineModel<PatientFormValues>({ required: true })
const props = defineProps<{ errors: Partial<Record<keyof PatientFormValues, string>> }>()

const numericWarnings = ref({ identificationNumber: false, contactNo: false })
function checkNumericInput(key: string, event: Event) {
  if (key !== 'identificationNumber' && key !== 'contactNo') return
  const input = event.target as HTMLInputElement
  numericWarnings.value[key] = /[^0-9]/.test(input.value)
  input.value = input.value.replace(/[^0-9]/g, '')
}

const textFields = [
  { key: 'name', label: 'Name', type: 'text', autocomplete: 'off', required: true },
  { key: 'identificationNumber', label: 'Identification number', type: 'text', autocomplete: 'off', required: false },
  { key: 'contactNo', label: 'Contact number', type: 'tel', autocomplete: 'off', required: false },
] as const

// Drug allergy is answered explicitly: "none known" is a recorded answer, never a blank or a typed "no".
const ALLERGY_OPTIONS = [
  { value: 'none', label: 'No known drug allergies' },
  { value: 'has', label: 'Has drug allergies' },
] as const
// "Has drug allergies" chosen before any is typed.
const listingAllergies = ref(false)
const allergyLabelId = useId()
const allergyInput = ref<{ $el?: HTMLElement } | null>(null)
const allergyAnswer = computed<string>({
  get: () => drugAllergyAnswer(model.value.drugAllergy) || (listingAllergies.value ? 'has' : ''),
  set: (answer) => {
    listingAllergies.value = answer === 'has'
    if (answer === 'none') {
      model.value.drugAllergy = NO_KNOWN_DRUG_ALLERGIES
    }
    else {
      // Keep a typed list when "Has drug allergies" is chosen again; drop a "none" answer.
      if (drugAllergyAnswer(model.value.drugAllergy) !== 'has' || answer === '')
        model.value.drugAllergy = ''
      if (answer === 'has')
        nextTick(() => allergyInput.value?.$el?.focus())
    }
  },
})

const cards = [
  { key: 'hasPoorCard', label: 'Has POOR card?' },
  { key: 'hasBS2Card', label: 'Has BS2 card?' },
  { key: 'hasSabaiCard', label: 'Has Sabai card?' },
] as const
</script>

<template>
  <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
    <FormField
      v-for="f in textFields"
      :key="f.key"
      v-slot="{ id, describedby, invalid }"
      :label="f.label"
      :required="f.required"
      :error="f.key !== 'name' && numericWarnings[f.key] ? 'Use numbers only. Leave it blank if unknown.' : props.errors[f.key]"
    >
      <Input
        :id="id"
        v-model="model[f.key]"
        @input.capture="checkNumericInput(f.key, $event)"
        :type="f.type"
        :autocomplete="f.autocomplete"
        :inputmode="f.key === 'name' ? undefined : 'numeric'"
        :placeholder="f.key === 'identificationNumber' ? 'eg. 100123456' : f.key === 'contactNo' ? 'eg 088234567' : undefined"
        :aria-describedby="describedby"
        :aria-invalid="invalid || undefined"
        :data-field="f.key"
      />
    </FormField>
    <FormField v-slot="{ id, describedby, invalid }" label="Gender" required :error="props.errors.gender">
      <NativeSelect
        :id="id"
        v-model="model.gender"
        :aria-describedby="describedby"
        :aria-invalid="invalid || undefined"
        data-field="gender"
      >
        <NativeSelectOption value="">
          Select an option
        </NativeSelectOption>
        <NativeSelectOption value="male">
          Male
        </NativeSelectOption>
        <NativeSelectOption value="female">
          Female
        </NativeSelectOption>
      </NativeSelect>
    </FormField>
    <!-- Full width, so both answers fit on one row and the list of drugs has room. -->
    <div class="flex min-w-0 flex-col gap-1.5 sm:col-span-2" data-field-group="drugAllergy">
      <p :id="allergyLabelId" class="text-xs font-semibold touch:text-sm">
        Drug allergy
        <span class="text-destructive" aria-hidden="true">*</span>
        <span class="sr-only">(required)</span>
      </p>
      <ChoiceGroup
        v-model="allergyAnswer"
        :options="ALLERGY_OPTIONS"
        :labelledby="allergyLabelId"
        :invalid="!!props.errors.drugAllergy && allergyAnswer !== 'has'"
        data-field="drugAllergyAnswer"
      />
      <FormField
        v-if="allergyAnswer === 'has'"
        v-slot="{ id, describedby, invalid }"
        label="Which drugs?"
        hide-label
        hint="Separate several with commas, e.g. Penicillin, Ibuprofen"
        :error="props.errors.drugAllergy"
      >
        <Input
          :id="id"
          ref="allergyInput"
          v-model="model.drugAllergy"
          placeholder="Which drugs?"
          autocomplete="off"
          :aria-describedby="describedby"
          :aria-invalid="invalid || undefined"
          data-field="drugAllergy"
        />
      </FormField>
      <p v-else-if="props.errors.drugAllergy" class="text-xs font-medium text-destructive touch:text-sm" role="alert">
        Ask the patient, then choose one.
      </p>
    </div>
    <FormField v-slot="{ id, describedby, invalid }" label="Date of birth" required :error="props.errors.dateOfBirth">
      <Input
        :id="id"
        v-model="model.dateOfBirth"
        type="date"
        :aria-describedby="describedby"
        :aria-invalid="invalid || undefined"
        data-field="dateOfBirth"
      />
    </FormField>
    <fieldset class="border border-border sm:col-span-2">
      <legend class="sr-only">
        Cards
      </legend>
      <div class="grid grid-cols-1 divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div v-for="c in cards" :key="c.key" class="flex min-h-9 items-center gap-2 px-3 py-1.5 touch:min-h-11">
          <Checkbox :id="`pf-${c.key}`" v-model="model[c.key]" />
          <Label :for="`pf-${c.key}`" class="flex-1 cursor-pointer">{{ c.label }}</Label>
        </div>
      </div>
    </fieldset>
    <FormField v-slot="{ id, describedby }" label="Tags" hint="Optional. e.g. Follow-up, Mobility aid" class="sm:col-span-2">
      <TagInput :id="id" v-model="model.tags" :describedby="describedby" />
    </FormField>
  </div>
</template>
