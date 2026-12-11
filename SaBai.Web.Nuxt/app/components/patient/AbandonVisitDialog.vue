<script setup lang="ts">
import { PhProhibit } from '@phosphor-icons/vue'
import { toast } from 'vue-sonner'
import { Button } from '@/components/ui/button'

/** Confirms abandoning a visit: it stops counting in station queues and cannot be resumed. */
const props = defineProps<{ visitId: string, patientId: string, name: string }>()
const emit = defineEmits<{ close: [], abandoned: [] }>()

const abandon = useAbandonVisit()
const serverError = ref<string | null>(null)

async function confirm() {
  if (abandon.isPending.value)
    return
  serverError.value = null
  try {
    await abandon.mutateAsync({ id: props.visitId, patientId: props.patientId })
    toast.success('Visit marked abandoned.')
    emit('abandoned')
  }
  catch (error) {
    serverError.value = getApiErrorMessage(error, 'Couldn\'t mark the visit abandoned. This needs a connection.')
  }
}
</script>

<template>
  <AppDialog title="Mark this visit abandoned?" size="sm" @close="emit('close')">
    <p>
      <span class="font-semibold">{{ props.name }}</span> will no longer count in any station's waiting numbers.
    </p>
    <p class="mt-2 text-xs text-muted-foreground touch:text-sm">
      This cannot be undone. If the patient comes back, start a new visit: an abandoned visit cannot be resumed.
    </p>
    <FormErrorNote v-if="serverError" :message="serverError" class="mt-2" />
    <template #footer>
      <Button variant="outline" :disabled="abandon.isPending.value" @click="emit('close')">
        Keep visit open
      </Button>
      <Button variant="destructive" :disabled="abandon.isPending.value" @click="confirm">
        <PhProhibit aria-hidden="true" /> {{ abandon.isPending.value ? 'Saving…' : 'Mark abandoned' }}
      </Button>
    </template>
  </AppDialog>
</template>
