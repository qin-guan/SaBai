<script setup lang="ts">
import { formatPatientName } from '~/utils/patient'
import { PhTrash } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'

/** Confirms deleting a patient. It is a soft delete: an admin can restore them from Settings. */
const props = defineProps<{ patientId: string, name: string }>()
const emit = defineEmits<{ close: [], deleted: [] }>()

const deletePatient = useDeletePatient()
const serverError = ref<string | null>(null)

async function confirm() {
  if (deletePatient.isPending.value)
    return
  serverError.value = null
  try {
    await deletePatient.mutateAsync(props.patientId)
    toast.success(`${formatPatientName(props.name)} deleted.`, { description: 'An admin can restore them from Settings → Deleted patients.' })
    emit('deleted')
  }
  catch (error) {
    serverError.value = getApiErrorMessage(error, 'Couldn\'t delete the patient. Deleting needs a connection.')
  }
}
</script>

<template>
  <AppDialog title="Delete this patient?" size="sm" @close="emit('close')">
    <p>
      <span class="font-semibold">{{ formatPatientName(props.name) }}</span> and all their visits will be hidden from every list and search.
    </p>
    <p class="mt-2 text-xs text-muted-foreground touch:text-sm">
      Nothing is erased. Their records, photo and face are kept, and an admin can restore them from Settings → Deleted patients.
    </p>
    <FormErrorNote v-if="serverError" :message="serverError" class="mt-2" />
    <template #footer>
      <Button variant="outline" :disabled="deletePatient.isPending.value" @click="emit('close')">
        Keep patient
      </Button>
      <Button variant="destructive" :disabled="deletePatient.isPending.value" @click="confirm">
        <PhTrash aria-hidden="true" /> {{ deletePatient.isPending.value ? 'Deleting…' : 'Delete patient' }}
      </Button>
    </template>
  </AppDialog>
</template>
