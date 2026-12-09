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
  variant?: 'success' | 'outline' | 'default'
  remarks?: string
  /** Button text; defaults to "New visit". */
  label?: string
  buttonClass?: string
}>(), { size: 'default', variant: 'success', remarks: undefined, label: 'New visit', buttonClass: undefined })
const emit = defineEmits<{ start: [] }>()

const { start, busy, villageLoading, creating, duplicate, confirm, cancel } = useStartVisit()

const asking = ref(false)
const draftRemarks = ref('')

function onClick() {
  if (props.remarks !== undefined) {
    emit('start')
    void start(props.patientId, normalizeRegistrationRemarks(props.remarks))
    return
  }
  draftRemarks.value = ''
  asking.value = true
}

async function startWithRemarks() {
  const remarks = normalizeRegistrationRemarks(draftRemarks.value)
  asking.value = false
  emit('start')
  await start(props.patientId, remarks)
}
</script>

<template>
  <Button
    :variant="props.variant"
    :size="props.size"
    :class="props.buttonClass"
    :disabled="busy || villageLoading"
    :aria-label="`Start a new visit for ${name}`"
    @click.stop.prevent="onClick"
  >
    <PhPlus v-if="props.label === 'New visit'" aria-hidden="true" /> {{ busy ? 'Starting…' : props.label }}
  </Button>

  <AppDialog v-if="asking" title="New visit" size="sm" @close="asking = false">
    <p class="mb-3">
      Start a visit for {{ name }}.
    </p>
    <RegistrationRemarksField v-model="draftRemarks" />
    <template #footer>
      <Button variant="outline" @click="asking = false">
        Cancel
      </Button>
      <Button variant="success" @click="startWithRemarks">
        Start visit
      </Button>
    </template>
  </AppDialog>

  <AppDialog v-if="duplicate" title="Start another visit?" size="sm" @close="cancel">
    <p>
      A visit was just opened for {{ name }}<template v-if="duplicate.existingVisitDate">
        at {{ duplicate.existingVisitDate.toLocaleTimeString() }}
      </template>. Start another one anyway?
    </p>
    <template #footer>
      <Button variant="outline" @click="cancel">
        Cancel
      </Button>
      <Button variant="success" :disabled="creating" @click="confirm">
        {{ creating ? 'Starting…' : 'Start another visit' }}
      </Button>
    </template>
  </AppDialog>
</template>
