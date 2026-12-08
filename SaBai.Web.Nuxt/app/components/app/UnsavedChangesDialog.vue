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
    size="md"
    @close="props.guard.stay()"
  >
    <p class="text-sm text-muted-foreground">
      If you leave without saving, your changes will be lost.
    </p>
    <template #footer>
      <!-- One row, never wrapped: the dialog is wide enough on larger screens, and phones get shorter labels. -->
      <div class="flex w-full flex-nowrap justify-end gap-2">
        <Button variant="outline" :disabled="props.guard.saving.value" @click="props.guard.stay()">
          Keep editing
        </Button>
        <Button variant="destructive" :disabled="props.guard.saving.value" @click="props.guard.discard()">
          Discard<span class="hidden sm:inline">&nbsp;changes</span>
        </Button>
        <Button
          v-if="props.guard.canSave"
          variant="success"
          :disabled="props.guard.saving.value"
          @click="props.guard.saveAndLeave()"
        >
          <template v-if="props.guard.saving.value">
            Saving…
          </template>
          <template v-else>
            Save<span class="hidden sm:inline">&nbsp;and leave</span>
          </template>
        </Button>
      </div>
    </template>
  </AppDialog>
</template>
