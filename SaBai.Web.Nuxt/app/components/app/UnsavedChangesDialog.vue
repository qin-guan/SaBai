<script setup lang="ts">
import { Button } from '@/components/ui/button'
import type { UnsavedChangesGuard } from '~/composables/useUnsavedChangesGuard'

/** The prompt shown when leaving a form with unsaved changes; see `useUnsavedChangesGuard`. */
const props = withDefaults(
  defineProps<{ guard: UnsavedChangesGuard, what?: string }>(),
  { what: 'this form' },
)
</script>

<template>
  <AppDialog
    v-if="props.guard.open.value"
    title="Unsaved changes"
    :description="`You have unsaved changes in ${props.what}. Save them before leaving?`"
    size="sm"
    @close="props.guard.stay()"
  >
    <p class="text-sm text-muted-foreground">
      If you leave without saving, your changes will be lost.
    </p>
    <template #footer>
      <Button variant="outline" :disabled="props.guard.saving.value" @click="props.guard.stay()">
        Keep editing
      </Button>
      <Button variant="destructive" :disabled="props.guard.saving.value" @click="props.guard.discard()">
        Discard changes
      </Button>
      <Button
        v-if="props.guard.canSave"
        variant="success"
        :disabled="props.guard.saving.value"
        @click="props.guard.saveAndLeave()"
      >
        {{ props.guard.saving.value ? 'Saving…' : 'Save and leave' }}
      </Button>
    </template>
  </AppDialog>
</template>
