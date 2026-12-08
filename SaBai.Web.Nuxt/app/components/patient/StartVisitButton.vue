<script setup lang="ts">
import { PhPlus } from '@phosphor-icons/vue'
import { Button } from '@/components/ui/button'
import { normalizeRegistrationRemarks } from '~/utils/registrationRemarks'

/**
 * "New Visit" for one patient: starts a visit in the selected village and
 * opens vitals, confirming first if a visit was opened recently.
 *
 * Registration remarks are optional notes saved on the visit. Without a
 * `remarks` prop the button first asks for them in a small dialog; a parent
 * that already has a remarks field (the face-match list) passes them in and
 * the visit starts straight away.
 */
const props = withDefaults(defineProps<{
  patientId: string
  name: string
  size?: 'default' | 'sm' | 'lg'
  /** `outline` where starting a visit is not the screen's main action (a station form, whose save is). */
  variant?: 'success' | 'outline'
  remarks?: string
}>(), { size: 'default', variant: 'success', remarks: undefined })

const { start, busy, villageLoading, creating, duplicate, confirm, cancel } = useStartVisit()

const asking = ref(false)
const draftRemarks = ref('')

function onClick() {
  if (props.remarks !== undefined) {
    void start(props.patientId, normalizeRegistrationRemarks(props.remarks))
    return
  }
  draftRemarks.value = ''
  asking.value = true
}

async function startWithRemarks() {
  const remarks = normalizeRegistrationRemarks(draftRemarks.value)
  asking.value = false
  await start(props.patientId, remarks)
}
</script>

<template>
  <Button
    :variant="props.variant"
    :size="props.size"
    :disabled="busy || villageLoading"
    :aria-label="`Start a new visit for ${name}`"
    @click.stop.prevent="onClick"
  >
    <PhPlus aria-hidden="true" /> {{ busy ? 'Starting…' : 'New Visit' }}
  </Button>

  <AppDialog v-if="asking" title="New Visit" size="sm" @close="asking = false">
    <p class="mb-3">
      Start a visit for {{ name }}.
    </p>
    <RegistrationRemarksField v-model="draftRemarks" />
    <template #footer>
      <Button variant="outline" @click="asking = false">
        Cancel
      </Button>
      <Button variant="success" @click="startWithRemarks">
        Start Visit
      </Button>
    </template>
  </AppDialog>

  <AppDialog v-if="duplicate" title="Duplicate Visit" size="sm" @close="cancel">
    <p>
      A visit was just opened for {{ name }}<template v-if="duplicate.existingVisitDate">
        at {{ duplicate.existingVisitDate.toLocaleTimeString() }}
      </template>. Start another visit anyway, or cancel to keep using it?
    </p>
    <template #footer>
      <Button variant="outline" @click="cancel">
        Cancel
      </Button>
      <Button variant="success" :disabled="creating" @click="confirm">
        {{ creating ? 'Creating...' : 'Confirm' }}
      </Button>
    </template>
  </AppDialog>
</template>
