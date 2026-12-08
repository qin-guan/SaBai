<script setup lang="ts">
import { PhFloppyDisk } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { ReferralPartner } from '@/composables/useReferralPartners'

const props = defineProps<{
  partner: ReferralPartner | null
}>()
const emit = defineEmits<{ close: [] }>()

const isEditing = computed(() => !!props.partner)

const form = ref({
  name: props.partner?.name ?? '',
  remarks: props.partner?.remarks ?? '',
  isActive: props.partner?.isActive ?? true,
})

const nameError = ref('')
const formEl = ref<HTMLFormElement>()

const createPartner = useCreateReferralPartner()
const updatePartner = useUpdateReferralPartner()
const saving = computed(() => createPartner.isPending.value || updatePartner.isPending.value)

async function submit() {
  if (saving.value) return
  nameError.value = ''

  if (!form.value.name.trim()) {
    nameError.value = 'Enter the partner name.'
    focusFirstInvalid(formEl.value)
    return
  }

  const values = { name: form.value.name, remarks: form.value.remarks, isActive: form.value.isActive }
  try {
    if (isEditing.value) {
      notifySaved(await updatePartner.mutateAsync({ id: props.partner!.id, ...values }), 'Referral partner updated.')
    }
    else {
      notifySaved(await createPartner.mutateAsync(values), 'Referral partner added.')
    }
    emit('close')
  }
  catch (err) {
    toast.error(getApiErrorMessage(err, isEditing.value ? "Couldn't update the referral partner." : "Couldn't add the referral partner."))
  }
}

useSaveShortcut(submit)
</script>

<template>
  <AppDialog :title="isEditing ? `Edit ${props.partner!.name}` : 'New referral partner'" size="sm" @close="emit('close')">
    <form id="referral-partner-form" ref="formEl" novalidate class="flex flex-col gap-3" @submit.prevent="submit">
      <FormField v-slot="{ id, describedby, invalid }" label="Partner name" required :error="nameError">
        <Input
          :id="id"
          v-model="form.name"
          placeholder="e.g. Siem Reap Provincial Hospital"
          :aria-describedby="describedby"
          :aria-invalid="invalid || undefined"
        />
      </FormField>

      <FormField v-slot="{ id, describedby }" label="Remarks" hint="Address, specialty, or contact details.">
        <Textarea
          :id="id"
          v-model="form.remarks"
          rows="3"
          placeholder="e.g. Eye clinic, 2nd floor. Open Mon–Fri."
          :aria-describedby="describedby"
        />
      </FormField>

      <div class="flex items-center gap-2 pt-1">
        <Checkbox
          id="partner-active"
          :model-value="form.isActive"
          @update:model-value="(v) => { form.isActive = v === true }"
        />
        <Label for="partner-active" class="text-xs font-semibold">
          Active (shown at the referral booth)
        </Label>
      </div>
    </form>

    <template #footer>
      <Button variant="outline" @click="emit('close')">
        Cancel
      </Button>
      <Button type="submit" form="referral-partner-form" variant="success" :disabled="saving">
        <PhFloppyDisk aria-hidden="true" /> {{ saving ? 'Saving…' : 'Save partner' }}
      </Button>
    </template>
  </AppDialog>
</template>
