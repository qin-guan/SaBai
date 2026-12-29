import { describe, expect, it } from 'vitest'
import { defineComponent, ref } from 'vue'
import PatientFields from '~/components/patient/PatientFields.vue'
import RHFInput from '~/classic/components/interactive/RHF/RHFInput.vue'
import { FormProvider, useForm } from '~/classic/lib/form'
import { blankPatientForm, validatePatientForm } from '~/utils/patientForm'
import { mountWithApp, settle, waitFor } from './support'

const ClassicHarness = defineComponent({
  components: { FormProvider, RHFInput },
  setup() { const form = useForm({ defaultValues: { identificationNumber: '', contactNo: '' } }); return { form } },
  template: '<FormProvider v-bind="form"><RHFInput name="identificationNumber" label="Identification number" type="text" digits-only placeholder="eg. 100123456" /><RHFInput name="contactNo" label="Phone number" type="text" digits-only placeholder="eg 088234567" /></FormProvider>',
})
const NewHarness = defineComponent({
  components: { PatientFields },
  setup() { return { form: ref(blankPatientForm()) } },
  template: '<PatientFields v-model="form" :errors="{}" />',
})

for (const [name, component, selector, key, placeholder] of [
  ['current ID', NewHarness, '[data-field="identificationNumber"]', 'identificationNumber', 'eg. 100123456'],
  ['classic ID', ClassicHarness, '#identificationNumber', 'identificationNumber', 'eg. 100123456'],
  ['current phone', NewHarness, '[data-field="contactNo"]', 'contactNo', 'eg 088234567'],
  ['classic phone', ClassicHarness, '#contactNo', 'contactNo', 'eg 088234567'],
] as const) {
  describe(`${name} identification number`, () => {
    it('rejects letters and pasted non-digits, warns, and preserves leading zeros', async () => {
      const { wrapper } = mountWithApp(component, {})
      await waitFor(() => wrapper.find(selector).exists(), 'identification number field')
      const input = wrapper.get(selector)
      expect(input.attributes('placeholder')).toBe(placeholder)
      expect(input.attributes('inputmode')).toBe('numeric')
      if (key === 'contactNo') {
        await input.setValue('088 234 567')
        await settle()
        expect((input.element as HTMLInputElement).value).toBe('088234567')
      }
      if (name.startsWith('current')) expect(wrapper.get('[data-field="contactNo"]').attributes('placeholder')).toBe('eg 088234567')
      await input.setValue('NA')
      await settle()
      expect((input.element as HTMLInputElement).value).toBe('')
      expect(wrapper.text()).toContain('Use numbers only')
      await input.setValue('0012NIL-34')
      await settle()
      expect((input.element as HTMLInputElement).value).toBe('001234')
      await input.setValue('0012345')
      await settle()
      expect((input.element as HTMLInputElement).value).toBe('0012345')
      expect(wrapper.text()).not.toContain('Use numbers only')
      const form = (wrapper.vm as unknown as { form: any }).form
      expect(name.startsWith('current') ? form[key] : form.getValues(key)).toBe('0012345')
    })
  })
}

it('rejects invalid draft values on save but allows blank and leading zeros', () => {
  for (const identificationNumber of ['NA', 'NIL', '123-45', '1e5'])
    expect(validatePatientForm({ ...blankPatientForm(), identificationNumber })).toHaveProperty('identificationNumber')
  for (const identificationNumber of ['', '001234'])
    expect(validatePatientForm({ ...blankPatientForm(), identificationNumber })).not.toHaveProperty('identificationNumber')
})

it('validates phone drafts without requiring a phone number', () => {
  for (const contactNo of ['NA', 'NIL', '088 234 567', '+8551234', '1e5'])
    expect(validatePatientForm({ ...blankPatientForm(), contactNo })).toHaveProperty('contactNo')
  for (const contactNo of ['', '088234567'])
    expect(validatePatientForm({ ...blankPatientForm(), contactNo })).not.toHaveProperty('contactNo')
})
